-- An explicit form submit is already a decision. Create and confirm in one
-- transaction so a lost HTTP response can safely retry the same request.
create table if not exists public.task_form_requests (
  actor uuid not null references auth.users on delete cascade,
  request_key uuid not null,
  fingerprint bytea not null,
  task_id uuid not null references public.tasks on delete cascade,
  primary key(actor, request_key)
);
alter table public.task_form_requests enable row level security;
revoke all on public.task_form_requests from public, anon, authenticated;

create or replace function public.submit_task_form(
  request_key uuid, family uuid, target uuid, kind text, patch jsonb,
  labels text[] default null, completed timestamptz default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  fp bytea := sha256(convert_to(jsonb_build_array(family,target,kind,patch,labels,completed)::text,'UTF8'));
  previous public.task_form_requests;
  t public.tasks;
  f uuid;
  result jsonb;
  saved uuid;
begin
  if uid is null or request_key is null then return '{"error":"INVALID_INPUT"}'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text || request_key::text,0));
  select * into previous from public.task_form_requests r
    where r.actor=uid and r.request_key=submit_task_form.request_key;
  if found and previous.fingerprint <> fp then return '{"error":"CONFLICT"}'; end if;
  if target is null then
    f := family;
  else
    select family_id into f from public.tasks where id=target and confirmed;
    if family is not null and family is distinct from f then return '{"error":"NOT_FOUND"}'; end if;
  end if;
  perform 1 from public.family_memberships where user_id=uid and family_id=f and role in ('adult','owner') for share;
  if not found then return '{"error":"NOT_FOUND"}'; end if;
  if previous.task_id is not null then
    saved := previous.task_id;
  else
    if target is not null then
      select * into t from public.tasks where id=target and family_id=f and confirmed for update;
      if not found then return '{"error":"NOT_FOUND"}'; end if;
    end if;
    if completed is not null and patch->>'status' is distinct from 'done' then return '{"error":"INVALID_INPUT"}'; end if;
    if labels is not null and (cardinality(labels)>100 or exists (select 1 from unnest(labels) l where length(l)>200)) then
      return '{"error":"INVALID_INPUT"}';
    end if;
    result := public.task_proposal('create',null,f,kind,target,patch);
    if result->>'state' is distinct from 'pending' then return result; end if;
    result := public.task_proposal('confirm',split_part(result->>'proposalId',':',2)::uuid);
    if result->>'state' is distinct from 'completed' then return result; end if;
    saved := (result->>'taskId')::uuid;
    if labels is not null or completed is not null then
      update public.tasks set tags=coalesce(labels,tags),completed_at=coalesce(completed,completed_at) where id=saved;
    end if;
    if t.status='done' and patch ? 'recurrence' and patch->>'recurrence' <> t.recurrence then
      update public.tasks set recurrence=patch->>'recurrence',
        recurrence_until=case when patch->>'recurrence'<>'none' then recurrence_until end
        where family_id=f and recurrence_parent_id=t.id and status='open';
    end if;
    insert into public.task_form_requests values(uid,request_key,fp,saved);
  end if;
  select * into t from public.tasks where id=saved and family_id=f and confirmed;
  if not found then return '{"error":"NOT_FOUND"}'; end if;
  return jsonb_build_object('task',to_jsonb(t));
end;
$$;
revoke all on function public.submit_task_form(uuid,uuid,uuid,text,jsonb,text[],timestamptz) from public,anon;
grant execute on function public.submit_task_form(uuid,uuid,uuid,text,jsonb,text[],timestamptz) to authenticated;
