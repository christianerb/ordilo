-- Empty by default. No user or binding identifiers are shipped in migrations.
create table if not exists public.wa_pilot_windows (
  binding uuid primary key references public.channel_connections(id) on delete cascade,
  starts_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null,
  used integer not null default 0 check (used between 0 and 100),
  check (expires_at > starts_at and expires_at <= starts_at + interval '2 hours')
);
alter table public.wa_pilot_windows enable row level security;
revoke all on public.wa_pilot_windows from public,anon,authenticated,service_role;
grant select,update(used) on public.wa_pilot_windows to service_role;

-- Even a direct service-role update must not reset or refill an active window.
create or replace function public.wa_guard_pilot_usage()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.used is distinct from old.used+1 then
    raise exception 'Pilot consumption must advance by one' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function public.wa_guard_pilot_usage() from public,anon,authenticated;
drop trigger if exists wa_pilot_usage_step on public.wa_pilot_windows;
create trigger wa_pilot_usage_step before update of used on public.wa_pilot_windows
  for each row execute function public.wa_guard_pilot_usage();

-- One model attempt per event, including after a lost lease.
create or replace function public.wa_reserve(job bigint,claim uuid,budget int,reply_to text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a jsonb; j public.wa_jobs; previous public.wa_jobs; last_job bigint; candidates bigint[];
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox' for update;
  a:=public.wa_authority(job,claim);
  if a is null or j.reserved or j.id is null then return null; end if;
  -- Only an operator-created window on this exact live connection can spend
  -- test credits. The conditional update serializes the last credit. No
  -- changes to billing, model cost records, consent or per-event deduplication.
  update public.wa_pilot_windows w set used=w.used+1
    where w.binding=j.binding and w.used<100
      and j.received_at>=w.starts_at and j.received_at<w.expires_at
      and statement_timestamp()>=w.starts_at and statement_timestamp()<w.expires_at;
  if not found then
    insert into public.chat_usage(family_id,usage_date,message_count)
      values((a->>'family')::uuid,(now() at time zone 'UTC')::date,1)
      on conflict(family_id,usage_date) do update set message_count=public.chat_usage.message_count+1
        where public.chat_usage.message_count<budget;
    if not found then return '{"limited":true}'; end if;
  end if;
  update public.wa_jobs set reserved=true where id=job;
  -- Prefer an explicit reply. Without one only infer a single question
  -- from the last inbound event, including any of its split siblings.
  select max(id) into last_job from public.wa_jobs
    where binding=j.binding and id<job and batch_id is null;
  select array_agg(id) into candidates from public.wa_jobs
    where binding=j.binding and subject=j.subject and grants=j.grants and phase='sent'
      and received_at>now()-interval '10 minutes' and followup is not null
      and case when reply_to is null then coalesce(batch_id,id)=last_job else sent_digest=reply_to end;
  if cardinality(candidates)=1 then
    select * into previous from public.wa_jobs where id=candidates[1];
    update public.wa_jobs set followup=null where id=previous.id;
    return jsonb_build_object('context',previous.followup,'source',previous.event_key);
  end if;
  return '{}';
end;
$$;
revoke all on function public.wa_reserve(bigint,uuid,int,text) from public,anon,authenticated;
grant execute on function public.wa_reserve(bigint,uuid,int,text) to service_role;
