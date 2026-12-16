-- Keep legacy/direct edits visible to optimistic concurrency checks.
alter table public.tasks add column if not exists action_version bigint not null default 1;
create or replace function public.bump_task_action_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.action_version := old.action_version + 1;
  return new;
end;
$$;
drop trigger if exists tasks_action_version on public.tasks;
create trigger tasks_action_version before update on public.tasks
  for each row execute function public.bump_task_action_version();

create table if not exists public.action_proposals (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families on delete cascade,
  actor_id uuid not null references auth.users on delete cascade,
  action text not null check (action in ('tasks.create','tasks.update','tasks.complete','tasks.reopen','tasks.dismiss')),
  target_id uuid,
  expected_version bigint,
  payload jsonb,
  state text not null default 'pending' check (state in ('pending','completed','rejected','replaced','expired','conflict')),
  expires_at timestamptz not null default (now() + interval '15 minutes')
);
create index if not exists pending_action_expiry on public.action_proposals(expires_at) where state = 'pending';
create table if not exists public.action_executions (
  proposal_id uuid primary key references public.action_proposals on delete cascade,
  task_id uuid not null,
  executed_at timestamptz not null default now()
);
alter table public.action_proposals enable row level security;
alter table public.action_executions enable row level security;
revoke all on public.action_proposals, public.action_executions from public, anon, authenticated;

-- Only normalized, immutable proposals are persisted. Caller identity always
-- comes from the JWT, including for the assignment notification trigger.
create or replace function public.task_proposal(
  operation text, proposal uuid default null, family uuid default null,
  kind text default null, target uuid default null, patch jsonb default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  p public.action_proposals;
  t public.tasks;
  v jsonb;
  result_id uuid;
  family_scope uuid;
  next_due date;
  next_recurrence text;
begin
  if actor is null or operation is null or operation not in ('create','get','revise','confirm','reject') then
    return '{"error":"INVALID_INPUT"}';
  end if;
  if operation = 'create' then
    family_scope := family;
  else
    select * into p from public.action_proposals where id = proposal and actor_id = actor for update;
    if not found then return '{"error":"NOT_FOUND"}'; end if;
    family_scope := p.family_id;
  end if;
  perform 1 from public.family_memberships
    where family_id = family_scope and user_id = actor and role in ('owner','adult') for share;
  if not found then return '{"error":"NOT_FOUND"}'; end if;

  if operation in ('get','confirm','reject') and
     (patch is not null or kind is not null or target is not null or family is not null) then
    return '{"error":"INVALID_INPUT"}';
  end if;
  if operation <> 'create' then
    if p.state = 'completed' and operation in ('get','confirm') then
      select task_id into result_id from public.action_executions where proposal_id = p.id;
      return jsonb_build_object('state',p.state,'taskId',result_id);
    end if;
    if p.state <> 'pending' then
      if operation = 'get' or (operation = 'reject' and p.state = 'rejected') then
        return jsonb_build_object('state',p.state);
      end if;
      return '{"error":"CONFLICT"}';
    end if;
    if p.expires_at <= clock_timestamp() then
      if operation = 'get' then return '{"state":"expired"}'; end if;
      update public.action_proposals set state = 'expired', payload = null where id = p.id;
      return '{"state":"expired"}';
    end if;
    if operation = 'reject' then
      update public.action_proposals set state = 'rejected', payload = null where id = p.id;
      return '{"state":"rejected"}';
    end if;
    if operation = 'revise' and (kind is distinct from p.action or target is distinct from p.target_id
       or family is not null or kind not in ('tasks.create','tasks.update')) then
      return '{"error":"INVALID_INPUT"}';
    end if;
    kind := p.action;
    target := p.target_id;
  end if;

  if kind is null or kind not in ('tasks.create','tasks.update','tasks.complete','tasks.reopen','tasks.dismiss')
     or (kind = 'tasks.create') <> (target is null) then
    return '{"error":"INVALID_INPUT"}';
  end if;
  if target is not null then
    select * into t from public.tasks where id = target and family_id = family_scope and confirmed for update;
    if not found then return '{"error":"NOT_FOUND"}'; end if;
    if operation <> 'create' and t.action_version <> p.expected_version then
      if operation = 'get' then return '{"state":"conflict"}'; end if;
      update public.action_proposals set state = 'conflict', payload = null where id = p.id;
      return '{"error":"CONFLICT"}';
    end if;
  end if;

  if operation in ('create','revise') then
    v := patch;
    if jsonb_typeof(v) is distinct from 'object' or v = '{}' or
       v - array['title','description','due_date','assigned_to','recurrence','status'] <> '{}' or
       (kind = 'tasks.create' and (not (v ? 'title') or v ? 'status')) or
       (kind = 'tasks.complete' and v <> '{"status":"done"}') or
       (kind = 'tasks.reopen' and v <> '{"status":"open"}') or
       (kind = 'tasks.dismiss' and v <> '{"status":"dismissed"}') or
       (v ? 'title' and (jsonb_typeof(v->'title') <> 'string' or length(btrim(v->>'title')) not between 1 and 200)) or
       (v ? 'description' and (jsonb_typeof(v->'description') not in ('string','null') or length(v->>'description') > 2000)) or
       (v ? 'status' and kind <> 'tasks.dismiss' and coalesce(v->>'status','') not in ('open','done')) or
       (v ? 'recurrence' and coalesce(v->>'recurrence','') not in ('none','weekly','biweekly','monthly','yearly')) or
       (v->>'due_date' is not null and v->>'due_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
      return '{"error":"INVALID_INPUT"}';
    end if;
  else
    v := p.payload;
  end if;
  if v->>'assigned_to' is not null then
    perform 1 from public.family_members where family_id = family_scope and id = (v->>'assigned_to')::uuid for share;
    if not found then return '{"error":"INVALID_INPUT"}'; end if;
  end if;
  next_due := case when v ? 'due_date' then (v->>'due_date')::date else t.due_date end;
  next_recurrence := coalesce(v->>'recurrence', t.recurrence, 'none');
  if next_recurrence <> 'none' and next_due is null then return '{"error":"INVALID_INPUT"}'; end if;

  if operation in ('create','revise') then
    if operation = 'revise' then
      update public.action_proposals set state = 'replaced', payload = null where id = p.id;
    end if;
    insert into public.action_proposals(family_id, actor_id, action, target_id, expected_version, payload)
      values(family_scope, actor, kind, target, t.action_version, v) returning * into p;
  end if;
  if operation <> 'confirm' then
    return jsonb_build_object('state','pending','proposalId','task-v2:' || p.id,
      'expiresAt',p.expires_at,'action',kind,'id',target,'values',v,
      'before',case when target is not null then jsonb_build_object(
        'title',t.title,'due_date',t.due_date,'description',t.description,
        'assigned_to',t.assigned_to,'recurrence',t.recurrence,'status',t.status) end);
  end if;

  if kind = 'tasks.create' then
    insert into public.tasks(family_id,title,description,due_date,assigned_to,recurrence,status,confirmed,confidence,tags)
      values(family_scope,v->>'title',v->>'description',next_due,(v->>'assigned_to')::uuid,
        next_recurrence,'open',true,1,'{}') returning id into result_id;
  else
    update public.tasks set
      title = coalesce(v->>'title',t.title),
      description = case when v ? 'description' then v->>'description' else t.description end,
      assigned_to = case when v ? 'assigned_to' then (v->>'assigned_to')::uuid else t.assigned_to end,
      due_date = next_due, recurrence = next_recurrence,
      recurrence_until = case when next_recurrence <> 'none' then t.recurrence_until end,
      status = coalesce(v->>'status',t.status)
      where id = target and family_id = family_scope returning id into result_id;
  end if;
  insert into public.action_executions(proposal_id,task_id) values(p.id,result_id);
  update public.action_proposals set state = 'completed', payload = null where id = p.id;
  return jsonb_build_object('state','completed','taskId',result_id);
exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format then
  return '{"error":"INVALID_INPUT"}';
end;
$$;
revoke all on function public.task_proposal(text,uuid,uuid,text,uuid,jsonb) from public, anon;
grant execute on function public.task_proposal(text,uuid,uuid,text,uuid,jsonb) to authenticated;

-- Scrub abandoned proposals even when the user never returns.
select cron.schedule('ordilo-expire-actions', '*/5 * * * *',
  $job$update public.action_proposals set state='expired',payload=null where state='pending' and expires_at <= now()$job$);
