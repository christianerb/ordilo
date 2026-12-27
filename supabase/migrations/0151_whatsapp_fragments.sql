-- Keep every provider event key for deduplication. A joined event was
-- consumed by another inbox job, never delivered or independently reserved.
alter table public.wa_jobs drop constraint if exists wa_jobs_phase_check;
alter table public.wa_jobs add constraint wa_jobs_phase_check
  check (phase in ('inbox','outbox','sent','dead','joined'));

-- Inspect every intervening job including already processed barriers.
create index if not exists wa_fragment_sequence on public.wa_jobs(subject,id);
create index if not exists wa_fragment_parent on public.wa_jobs(batch_id) where phase='joined';

-- Read an ordered prefix of an authorized chat or atomically replace it.
-- The database only sees ciphertext, never chat text or provider identifiers.
create or replace function public.wa_fragments(
  p_job bigint, p_claim uuid, p_original text,
  p_keys text[] default null, p_joined text default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  head public.wa_jobs;
  part public.wa_jobs;
  access jsonb;
  result jsonb := '[]'::jsonb;
  ids bigint[] := '{}';
  requested integer := cardinality(p_keys);
  last_at timestamptz;
begin
  if (p_keys is null) <> (p_joined is null) or requested not between 1 and 4 or
     (p_joined is not null and (length(p_joined) not between 40 and 16384 or p_joined=p_original))
    then return null; end if;
  select * into head from public.wa_jobs j where j.id=p_job and j.lease=p_claim
    and j.phase='inbox' and j.binding is not null and j.batch_id is null and j.reserved
    and j.queued_at is not null and j.file_origin is null and j.proposal_id is null
    and j.research_parent is null and j.available_at>clock_timestamp()
    and j.payload=p_original for update;
  if not found then return null; end if;
  access:=public.wa_authority(p_job,p_claim);
  if access is null or (access->'scopes' ? 'tasks.read') is not true
     or not exists(select from public.user_consents u where u.user_id=(access->>'actor')::uuid
                   and u.ai_data_sharing='granted')
    then return null; end if;
  select coalesce(max(received_at),head.received_at) into last_at
    from public.wa_jobs where phase='joined' and batch_id=head.id;
  for part in
    select * from public.wa_jobs j where j.subject=head.subject and j.id>head.id
      and not (j.phase='joined' and j.batch_id=head.id)
      order by j.id limit coalesce(requested,4) for update
  loop
    -- Never skip a barrier, including a split sibling or a different grant.
    exit when part.binding is distinct from head.binding or part.grants is distinct from head.grants
      or part.phase<>'inbox' or part.lease is not null or part.attempts<>0 or part.reserved
      or part.batch_id is not null or part.research_parent is not null or part.proposal_id is not null
      or part.file_origin is not null or part.payload is null or part.queued_at is null
      or part.queued_at<head.queued_at or part.queued_at>head.queued_at+interval '8 seconds'
      or part.received_at<last_at or part.received_at>head.received_at+interval '8 seconds'
      or (part.received_at at time zone 'Europe/Berlin')::date<>(head.received_at at time zone 'Europe/Berlin')::date;
    last_at:=part.received_at;
    ids:=array_append(ids,part.id);
    if p_keys is null then
      result:=result||jsonb_build_array(jsonb_build_object('event',part.event_key,'payload',part.payload));
    elsif part.event_key is distinct from p_keys[cardinality(ids)] then
      return null;
    end if;
  end loop;
  if p_keys is null then return result; end if;
  if head.available_at<=clock_timestamp() or cardinality(ids)<>requested or
     requested+(select count(*) from public.wa_jobs where phase='joined' and batch_id=head.id)>4
    then return null; end if;
  update public.wa_jobs set phase='joined',batch_id=head.id,payload=null where id=any(ids);
  update public.wa_jobs set payload=p_joined where id=head.id;
  return 'true'::jsonb;
end;
$$;
revoke all on function public.wa_fragments(bigint,uuid,text,text[],text) from public, anon, authenticated;
grant execute on function public.wa_fragments(bigint,uuid,text,text[],text) to service_role;
