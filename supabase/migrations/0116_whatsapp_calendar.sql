-- Only events created by this channel can subsequently be changed here.
create table if not exists public.wa_calendar_origins(
  event_id uuid primary key references public.calendar_events(id) on delete cascade,
  binding uuid not null references public.channel_connections(id) on delete cascade
);
alter table public.wa_calendar_origins enable row level security;
revoke all on public.wa_calendar_origins from public,anon,authenticated;
grant all on public.wa_calendar_origins to service_role;
alter table public.wa_jobs add column if not exists calendar_cipher text;
alter table public.wa_jobs add column if not exists calendar_result text;
create or replace function public.wa_calendar(job bigint,claim uuid,operation text,
  source_key text default null,reply_to text default null,cipher text default null,command jsonb default null)
returns text language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs; s public.wa_jobs; a jsonb; f uuid; actor uuid; answer text;
  title_value text; d date; start_at time; end_at time; rhythm text; target public.calendar_events;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox'
    and research_parent is null and batch_id is null for update;
  if not found then return null; end if;
  perform 1 from public.channel_connections where id=j.binding for update;
  a:=public.wa_authority(job,claim);
  if a is null or not (a->'scopes' ?& array['tasks.read','tasks.propose']) then return null; end if;
  f:=(a->>'family')::uuid; actor:=(a->>'actor')::uuid;
  perform 1 from public.user_consents where user_id=actor and ai_data_sharing='granted' for share;
  if not found then return null; end if;
  if j.calendar_result is not null then return j.calendar_result; end if;
  if operation='lookup' then
    select jsonb_agg(row_to_json(events))::text into answer from (
      select e.id,e.title,e.starts_on as day,to_char(e.starts_time,'HH24:MI') as start,
        to_char(e.ends_time,'HH24:MI') as "end"
      from public.calendar_events e join public.wa_calendar_origins o on e.id=o.event_id
      where o.binding=j.binding and e.created_by=actor and e.family_id=f
        and e.starts_on=(command->>'day')::date and lower(e.title)=lower(command->>'title')
        and e.recurrence='none' and not e.all_day and e.starts_on=e.ends_on
      limit 2
    ) events;
    return coalesce(answer,'[]');
  end if;
  if operation='prepare' then
    if coalesce(length(cipher),0) not between 32 and 8192 then return null; end if;
    update public.wa_jobs set calendar_cipher=null where binding=j.binding and id<job and calendar_cipher is not null;
    update public.wa_jobs set calendar_cipher=cipher where id=job;
    return 'prepared';
  end if;
  select * into s from public.wa_jobs where binding=j.binding and grants=j.grants and subject=j.subject
    and id<job and phase='sent' and sent_digest=reply_to and event_key=source_key and calendar_cipher is not null
    and received_at>now()-interval '15 minutes' for update;
  if not found then return null; end if;
  if operation='read' then return s.calendar_cipher; end if;
  if operation='cancel' then answer:='cancelled';
  elsif operation='apply' and s.calendar_cipher=cipher then
    perform pg_advisory_xact_lock(hashtextextended(f::text,110));
    title_value:=command->>'title';
    d:=(command->>'day')::date;
    start_at:=(command->>'start')::time;
    end_at:=(command->>'end')::time;
    rhythm:=command->>'repeat';
    if title_value is null or length(trim(title_value)) not between 1 and 160 or d is null
      or start_at is null or end_at is null or end_at<=start_at or rhythm is null
      or rhythm not in ('none','weekly','biweekly','monthly','yearly') then return null; end if;
    if command->>'action' in ('move','delete') then
      select * into target from public.calendar_events where id=(command->>'id')::uuid
        and family_id=f and exists(select from public.wa_calendar_origins o where o.event_id=calendar_events.id and o.binding=j.binding) and created_by=actor and title=title_value
        and starts_on=(command->>'oldDay')::date and starts_on=ends_on and recurrence='none'
        and not all_day and starts_time=(command->>'oldStart')::time and ends_time=(command->>'oldEnd')::time
        and note is null and location is null and document_id is null and responsible_member_id is null for update;
      if not found or exists(select from public.calendar_event_attendees where event_id=target.id) then return null; end if;
    end if;
    if command->>'action'='delete' then
      delete from public.calendar_events where id=target.id;
      answer:='deleted';
    elsif exists(select from public.calendar_events where family_id=f and starts_on=d and starts_time=start_at
      and lower(title)=lower(title_value) and id is distinct from target.id) then answer:='exists';
    elsif command->>'action'='create' then
      insert into public.calendar_events(family_id,title,starts_on,ends_on,starts_time,ends_time,all_day,recurrence,created_by)
        values(f,title_value,d,d,start_at,end_at,false,rhythm,actor) returning id into target.id;
      insert into public.wa_calendar_origins values(target.id,j.binding);
      answer:='created';
    elsif command->>'action'='move' then
      update public.calendar_events set starts_on=d,ends_on=d,starts_time=start_at,ends_time=end_at where id=target.id;
      answer:='moved';
    else return null; end if;
  else return null; end if;
  update public.wa_jobs set calendar_cipher=null where id=s.id;
  update public.wa_jobs set calendar_result=answer where id=j.id;
  return answer;
end;
$$;
revoke all on function public.wa_calendar(bigint,uuid,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.wa_calendar(bigint,uuid,text,text,text,text,jsonb) to service_role;
