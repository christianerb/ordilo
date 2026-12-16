-- Only a verified server adapter may stage a binding. The subject is a
-- keyed digest of the channel identity, never a phone number or credential.
create table if not exists public.channel_connections (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  actor_id uuid not null,
  foreign key (family_id,actor_id) references public.family_memberships(family_id,user_id) on delete cascade,
  channel text not null check (channel in ('whatsapp','mcp')),
  label text not null check (length(btrim(label)) between 1 and 80),
  subject_digest text not null check (subject_digest ~ '^[0-9a-f]{64}$'),
  requested text[] not null check (requested <@ array['tasks.read','tasks.propose'] and cardinality(requested)>0),
  grants text[] not null default '{}' check (grants <@ requested),
  expires_at timestamptz not null default (now()+interval '10 minutes'),
  activated_at timestamptz,
  revoked_at timestamptz
);
create unique index if not exists channel_active_subject on public.channel_connections(channel,subject_digest)
  where activated_at is not null and revoked_at is null;
alter table public.channel_connections enable row level security;
revoke all on public.channel_connections from public,anon,authenticated;
alter table public.action_proposals add column if not exists connection_id uuid
  references public.channel_connections(id) on delete cascade;
create index if not exists proposals_connection on public.action_proposals(connection_id) where connection_id is not null;

create or replace function public.manage_channels(
  family uuid, operation text default 'list', connection_id uuid default null, scopes text[] default '{}'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  c public.channel_connections;
  items jsonb;
begin
  perform 1 from public.family_memberships where user_id=actor and family_id=family and role in ('owner','adult') for share;
  if not found then return '{"error":"NOT_FOUND"}'; end if;
  if operation in ('allow','revoke') then
    select * into c from public.channel_connections where id=connection_id and actor_id=actor
      and family_id=family and revoked_at is null for update;
    if not found then return '{"error":"NOT_FOUND"}'; end if;
    if operation='allow' then
      if (c.activated_at is null and c.expires_at <= clock_timestamp()) or scopes is null
         or cardinality(scopes) not between 1 and 2 or not (scopes <@ c.requested) then
        return '{"error":"INVALID_INPUT"}';
      end if;
      update public.channel_connections set grants=scopes, activated_at=coalesce(activated_at,now()) where id=c.id;
    else
      update public.channel_connections set revoked_at=now(),grants='{}' where id=c.id;
    end if;
    -- Invalidate old previews on any change in authority.
    if operation='revoke' or scopes is distinct from c.grants then
      update public.action_proposals p set payload=null,state='rejected'
        where p.connection_id=c.id and p.state='pending';
    end if;
  elsif operation is distinct from 'list' then
    return '{"error":"INVALID_INPUT"}';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',x.id,'channel',x.channel,'label',x.label,'requested',x.requested,
    'grants',x.grants,'active',x.activated_at is not null) order by x.expires_at desc),'[]') into items
    from public.channel_connections x where x.actor_id=actor and x.family_id=family and x.revoked_at is null
    and (x.activated_at is not null or x.expires_at>now());
  return jsonb_build_object('connections',items);
exception when unique_violation then return '{"error":"CONFLICT"}';
end;
$$;
revoke all on function public.manage_channels(uuid,text,uuid,text[]) from public,anon;
grant execute on function public.manage_channels(uuid,text,uuid,text[]) to authenticated;

-- Identity is bound by the adapter. There is deliberately no family or user
-- parameter and no operation for confirming or executing an external write.
create or replace function public.channel_tasks(
  binding uuid, provider text, digest text, operation text, input jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  c public.channel_connections;
  t public.tasks;
  v jsonb;
  target uuid;
  proposal public.action_proposals;
  items jsonb;
  page_size integer;
  start_at integer;
begin
  select * into c from public.channel_connections where id=binding and channel=provider
    and subject_digest=digest and activated_at is not null and revoked_at is null for share;
  if not found then return '{"error":"FORBIDDEN"}'; end if;
  perform 1 from public.family_memberships where user_id=c.actor_id and family_id=c.family_id
    and role in ('owner','adult') for share;
  if not found then return '{"error":"FORBIDDEN"}'; end if;
  if jsonb_typeof(input) is distinct from 'object' then return '{"error":"INVALID_INPUT"}'; end if;
  if operation='proposal_status' then
    select * into proposal from public.action_proposals where id=(input->>'id')::uuid and connection_id=c.id;
    if not found then return '{"error":"NOT_FOUND"}'; end if;
    return jsonb_build_object('state',case when proposal.state='pending' and proposal.expires_at<=now()
      then 'expired' else proposal.state end);
  end if;
  if operation <> 'tasks.create' and not ('tasks.read'=any(c.grants)) then return '{"error":"FORBIDDEN"}'; end if;
  if operation in ('tasks.list','tasks.get') then
    page_size:=coalesce((input->>'limit')::integer,30);
    start_at:=coalesce((input->>'offset')::integer,0);
    if page_size not between 1 and 100 or start_at<0 then return '{"error":"INVALID_INPUT"}'; end if;
    select coalesce(jsonb_agg(q),'[]') into items from (
      select id,title,status,due_date from public.tasks where family_id=c.family_id and confirmed and
        case when operation='tasks.get' then id=(input->>'id')::uuid else
          (input->>'status'='all' or status=coalesce(input->>'status','open'))
          and (not (input ? 'from') or due_date>=(input->>'from')::date)
          and (not (input ? 'through') or due_date<=(input->>'through')::date) end
        order by due_date nulls last,id limit page_size+1 offset start_at
    ) q;
    if operation='tasks.get' then
      if jsonb_array_length(items)=0 then return '{"error":"NOT_FOUND"}'; end if;
      return jsonb_build_object('task',items->0);
    end if;
    return jsonb_build_object('tasks',items-page_size,'nextOffset',
      case when jsonb_array_length(items)>page_size then start_at+page_size end);
  end if;
  if not ('tasks.propose'=any(c.grants)) or operation is null or
     operation not in ('tasks.create','tasks.update','tasks.complete') then return '{"error":"FORBIDDEN"}'; end if;
  if operation<>'tasks.create' then
    target:=(input->>'id')::uuid;
    select * into t from public.tasks where id=target and family_id=c.family_id and confirmed for share;
    if not found then return '{"error":"NOT_FOUND"}'; end if;
  end if;
  v:=input->'values';
  if operation='tasks.complete' then
    v:='{"status":"done"}';
  elsif jsonb_typeof(v) is distinct from 'object' or v='{}' or v-array['title','due_date'] <> '{}'
     or (operation='tasks.create' and not (v ? 'title'))
     or (v ? 'title' and (jsonb_typeof(v->'title') <> 'string' or length(btrim(v->>'title')) not between 1 and 200))
     or (v->>'due_date' is not null and (v->>'due_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (v->>'due_date')::date is null))
     or (t.recurrence<>'none' and v->'due_date'='null') then
    return '{"error":"INVALID_INPUT"}';
  end if;
  insert into public.action_proposals(family_id,actor_id,connection_id,action,target_id,expected_version,payload)
    values(c.family_id,c.actor_id,c.id,operation,target,t.action_version,v) returning * into proposal;
  return jsonb_build_object('state','pending','proposalId','task-v2:'||proposal.id,'expiresAt',proposal.expires_at);
exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range then
  return '{"error":"INVALID_INPUT"}';
end;
$$;
revoke all on function public.channel_tasks(uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.channel_tasks(uuid,text,text,text,jsonb) to service_role;

-- Check authority again within the confirming transaction. An exception
-- here rolls back the task, trigger effects and ledger entry together.
create or replace function public.guard_channel_execution() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.state='replaced' then raise exception 'External proposals are immutable'; end if;
  perform 1 from public.channel_connections c where c.id=old.connection_id and c.actor_id=auth.uid()
    and c.actor_id=old.actor_id and c.family_id=old.family_id and c.activated_at is not null
    and c.revoked_at is null and 'tasks.propose'=any(c.grants)
    and (old.action='tasks.create' or 'tasks.read'=any(c.grants)) for share nowait;
  if not found then raise exception 'Connection unavailable'; end if;
  return new;
end;
$$;
drop trigger if exists guard_channel_execution on public.action_proposals;
create trigger guard_channel_execution before update of state on public.action_proposals
  for each row when (old.connection_id is not null and new.state in ('completed','replaced'))
  execute function public.guard_channel_execution();

create or replace function public.stage_channel(
  actor uuid, family uuid, provider text, digest text, display_name text, scopes text[]
) returns uuid language sql security invoker set search_path = '' as $$
  insert into public.channel_connections(actor_id,family_id,channel,subject_digest,label,requested)
  select actor,family,provider,digest,display_name,scopes from public.family_memberships
  where user_id=actor and family_id=family and role in ('owner','adult')
  returning id;
$$;
revoke all on function public.stage_channel(uuid,uuid,text,text,text,text[]) from public,anon,authenticated;
grant execute on function public.stage_channel(uuid,uuid,text,text,text,text[]) to service_role;
