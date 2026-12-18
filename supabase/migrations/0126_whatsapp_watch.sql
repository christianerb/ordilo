-- A single opt-in check uses the normal reminder queue and deadlines.
alter table public.wa_reminders add column if not exists is_watch boolean not null default false;
create table if not exists public.wa_watch_days (
  binding uuid references public.channel_connections(id) on delete cascade,
  local_day date not null,
  primary key(binding,local_day)
);
alter table public.wa_watch_days enable row level security;
alter table public.wa_watch_days force row level security;
revoke all on public.wa_watch_days from public,anon,authenticated;
grant select,insert,delete on public.wa_watch_days to service_role;

create or replace function public.wa_watch(job bigint,claim uuid,operation text,content text,
  due_at timestamptz default null,next_event text default null,body text default null,
  original text default null,reply_to text default null)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs; target timestamp; a jsonb;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox' for update;
  if not found or j.binding is null or content is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(j.binding::text,126));
  a:=public.wa_authority(job,claim);
  if a is null then return false; end if;
  if operation='off' then
    delete from public.wa_reminders where binding=j.binding and is_watch;
    if not public.wa_finish(job,claim,'outbox',content) then raise exception 'Lost watch lease'; end if;
    return true;
  end if;
  if not (a->'scopes' ? 'tasks.read') or public.wa_memory_read(job,claim) is null then return false; end if;
  if operation='prepare' then
    target:=due_at at time zone 'Europe/Berlin';
  elsif operation in ('confirm','cancel') then
    select r.send_at at time zone 'Europe/Berlin' into target from public.wa_reminders r
      join public.wa_jobs s on s.id=r.source
      where s.event_key=original and r.binding=j.binding and r.is_watch for update of r;
  else return false;
  end if;
  if target is null or target::time not between time '08:01' and time '20:00' then return false; end if;
  if operation<>'cancel' and exists(select from public.wa_watch_days where binding=j.binding and local_day=target::date)
    then return false; end if;
  if not public.wa_remind(job,claim,operation,content,due_at,next_event,body,original,reply_to) then return false; end if;
  if operation='prepare' then
    update public.wa_reminders set is_watch=true where source=job;
  elsif operation='confirm' then
    insert into public.wa_watch_days values(j.binding,target::date);
    delete from public.wa_watch_days where binding=j.binding and local_day<(now() at time zone 'Europe/Berlin')::date;
  end if;
  return true;
end;
$$;
revoke all on function public.wa_watch(bigint,uuid,text,text,timestamptz,text,text,text,text) from public,anon,authenticated;
grant execute on function public.wa_watch(bigint,uuid,text,text,timestamptz,text,text,text,text) to service_role;
