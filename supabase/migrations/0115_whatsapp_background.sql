-- Background work reuses the encrypted queue, sender authority, leases and retention.
alter table public.wa_jobs add column if not exists research_parent bigint references public.wa_jobs(id) on delete cascade;
create unique index if not exists wa_active_research on public.wa_jobs(binding)
  where research_parent is not null and phase in ('inbox','outbox');

create or replace function public.wa_research(job bigint,claim uuid,operation text,
  next_key text default null, sealed text default null, acknowledgement text default null)
returns text language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs; work public.wa_jobs; a jsonb;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox'
    and research_parent is null and batch_id is null for update;
  if not found then return 'unavailable'; end if;
  perform 1 from public.channel_connections where id=j.binding for update;
  a:=public.wa_authority(job,claim);
  if a is null or not (a->'scopes' ? 'tasks.read') then return 'unavailable'; end if;
  select * into work from public.wa_jobs where research_parent is not null and binding=j.binding and subject=j.subject
    and grants=j.grants and phase in ('inbox','outbox') for update;
  if operation='cancel' then
    if work.id is null then return 'idle'; end if;
    if work.phase='outbox' and work.lease is not null then return 'sending'; end if;
    update public.wa_jobs set phase='dead',payload=null,lease=null where id=work.id;
    return 'cancelled';
  elsif operation='status' then
    return case when work.id is null then 'idle' when work.phase='outbox' then 'sending'
      when work.lease is null then 'waiting' else 'running' end;
  end if;
  if operation is distinct from 'start' or not j.reserved or next_key is null or next_key !~ '^[a-f0-9]{64}$'
    or coalesce(length(sealed),0) not between 1 and 32768 or coalesce(length(acknowledgement),0) not between 1 and 8192
    or not exists(select from public.user_consents where user_id=(a->>'actor')::uuid and ai_data_sharing='granted')
    then return 'unavailable'; end if;
  insert into public.wa_jobs(research_parent,event_key,subject,binding,payload,received_at,grants,reserved)
    values(j.id,next_key,j.subject,j.binding,sealed,j.received_at,j.grants,true)
    on conflict do nothing;
  if not found then return 'busy'; end if;
  if not public.wa_finish(job,claim,'outbox',acknowledgement) then raise exception 'Lost research lease'; end if;
  return 'started';
end;
$$;
revoke all on function public.wa_research(bigint,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.wa_research(bigint,uuid,text,text,text,text) to service_role;

-- A normal turn never waits for research. The acknowledgement must be sent first.
create or replace function public.wa_claim_job()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs;
begin
  update public.wa_jobs set phase='dead',payload=null,lease=null
    where phase in ('inbox','outbox') and (received_at<=now()-interval '24 hours' or (attempts>=4 and available_at<=now()));
  update public.wa_jobs a set phase='dead',payload=null,lease=null from public.wa_jobs p
    where p.id=a.research_parent and p.phase='dead' and a.phase in ('inbox','outbox');
  select * into j from public.wa_jobs a where a.phase in ('inbox','outbox') and a.available_at<=now()
    and (a.research_parent is null or exists(select from public.wa_jobs p where p.id=a.research_parent and p.phase='sent'))
    and not exists(select 1 from public.wa_jobs b where b.subject=a.subject and b.research_parent is null
      and (coalesce(b.batch_id,b.id),b.id)<(coalesce(a.batch_id,a.id),a.id) and b.phase in ('inbox','outbox'))
    order by a.research_parent is not null,a.id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.wa_jobs set attempts=attempts+1,lease=gen_random_uuid(),available_at=now()+interval '90 seconds'
    where id=j.id returning * into j;
  return to_jsonb(j);
end;
$$;
revoke all on function public.wa_claim_job() from public,anon,authenticated;
grant execute on function public.wa_claim_job() to service_role;
