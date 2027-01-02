-- The file behind a calendar card while this chat may still read it. Null for
-- a card that did not come from a file.
create or replace function public.wa_card_file(card bigint)
returns uuid language sql stable security invoker set search_path='' as $$
  select u.file_ref from public.wa_jobs c join public.wa_jobs u on u.id=coalesce(c.file_origin,c.id)
    and u.binding=c.binding and u.subject=c.subject and u.grants=c.grants
  where c.id=card and u.file_ref is not null and u.received_at>now()-interval '24 hours';
$$;
revoke all on function public.wa_card_file(bigint) from public,anon,authenticated;
grant execute on function public.wa_card_file(bigint) to service_role;

-- A card for an event on a file lives as long as the file itself can be read.
-- It is sent once reading is done, which may take most of the former 15 minutes.
-- All other cards keep that limit.
create or replace function public.wa_calendar(job bigint,claim uuid,operation text,
  source_key text default null,reply_to text default null,cipher text default null,command jsonb default null)
returns text language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs; s public.wa_jobs; a jsonb; f uuid; actor uuid; answer text;
  title_value text; place text; d date; start_at time; end_at time; rhythm text;
  responsible uuid; target public.calendar_events;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox'
    and research_parent is null
    -- A reserved split child may prepare a new preview only. Decisions
    -- still require a separate inbound job and the matching sent digest.
    and (batch_id is null or (operation='prepare' and reserved and proposal_id is null)) for update;
  if not found then return null; end if;
  perform 1 from public.channel_connections where id=j.binding for update;
  a:=public.wa_authority(job,claim);
  if a is null or not (a->'scopes' ?& array['tasks.read','tasks.propose']) then return null; end if;
  f:=(a->>'family')::uuid; actor:=(a->>'actor')::uuid;
  perform 1 from public.user_consents where user_id=actor and ai_data_sharing='granted' for share;
  if not found then return null; end if;
  -- A lost prepare/revise response or outbox checkpoint must not cause
  -- the same correction to be interpreted again on the next inbox lease.
  if operation='resume' then
    if j.attempts<2 or j.calendar_cipher is null then return null; end if;
    if j.received_at<=now()-interval '15 minutes' and public.wa_card_file(j.id) is null then return 'expired'; end if;
    return j.calendar_cipher;
  end if;
  if j.calendar_result is not null then return j.calendar_result; end if;
  if operation='lookup' then
    select jsonb_agg(row_to_json(events))::text into answer from (
      select e.id,e.title,e.location,e.starts_on as day,to_char(e.starts_time,'HH24:MI') as start,
        to_char(e.ends_time,'HH24:MI') as "end",e.responsible_member_id as "responsibleMemberId"
      from public.calendar_events e join public.wa_calendar_origins o on e.id=o.event_id
      where o.binding=j.binding and e.created_by=actor and e.family_id=f
        and e.starts_on=(command->>'day')::date and lower(e.title)=lower(command->>'title')
        and e.recurrence='none' and e.starts_on=e.ends_on
      limit 2
    ) events;
    return coalesce(answer,'[]');
  end if;
  -- A bare correction can only refer to the last delivered turn. Select
  -- that turn before testing for a draft, so a topic change breaks the link.
  if operation in ('followup','revise') then
    select * into s from public.wa_jobs
      where binding=j.binding and subject=j.subject and grants=j.grants
        and coalesce(batch_id,id)<j.id and phase='sent' and sent_digest is not null
        and (reply_to is null or sent_digest=reply_to)
      order by available_at desc,id desc limit 1 for update;
    if not found or s.calendar_cipher is null
      or (s.received_at<=now()-interval '15 minutes' and public.wa_card_file(s.id) is null)
      or (source_key is not null and s.event_key<>source_key) then return null; end if;
    if operation='followup' then
      return jsonb_build_object('source',s.event_key,'cipher',s.calendar_cipher)::text;
    end if;
    -- Recheck under the same lock as replacement. A button or a second
    -- correction might have consumed the original while the model was running.
    if source_key is distinct from s.event_key then return null; end if;
  end if;
  if operation in ('prepare','revise') then
    if coalesce(length(cipher),0) not between 32 and 8192 then return null; end if;
    -- A correction may have queued before the split created its children.
    -- Invalidate by the same conversation order used for followup. A card for
    -- another file is an independent question and stays open.
    update public.wa_jobs set calendar_cipher=null where binding=j.binding
      and coalesce(batch_id,id)<coalesce(j.batch_id,j.id) and calendar_cipher is not null
      and (id=s.id or public.wa_card_file(id) is not distinct from public.wa_card_file(j.id));
    update public.wa_jobs set calendar_cipher=cipher where id=job;
    return 'prepared';
  end if;
  select * into s from public.wa_jobs where binding=j.binding and grants=j.grants and subject=j.subject
    and id<job and phase='sent' and sent_digest=reply_to and event_key=source_key and calendar_cipher is not null
    and (received_at>now()-interval '15 minutes' or public.wa_card_file(id) is not null) for update;
  if not found then return null; end if;
  if operation='read' then return s.calendar_cipher; end if;
  if operation='cancel' then answer:='cancelled';
  elsif operation='apply' and s.calendar_cipher=cipher then
    perform pg_advisory_xact_lock(hashtextextended(f::text,110));
    if s.batch_id is not null and command->>'action' is distinct from 'create' then return null; end if;
    title_value:=command->>'title';
    place:=command->>'location';
    if char_length(place)>200 then return null; end if;
    d:=(command->>'day')::date;
    start_at:=(command->>'start')::time;
    end_at:=(command->>'end')::time;
    rhythm:=command->>'repeat';
    responsible:=nullif(command->>'responsibleMemberId','')::uuid;
    if title_value is null or length(trim(title_value)) not between 1 and 160 or d is null
      or not (command ?& array['start','end']) or (start_at is null)<>(end_at is null)
      or end_at<=start_at or rhythm is null
      or rhythm not in ('none','weekly','biweekly','monthly','yearly') then return null; end if;
    if responsible is not null then
      perform 1 from public.family_members where family_id=f and id=responsible for share;
      if not found then return null; end if;
    end if;
    if command->>'action' in ('move','delete') then
      select * into target from public.calendar_events where id=(command->>'id')::uuid
        and family_id=f and exists(select from public.wa_calendar_origins o where o.event_id=calendar_events.id and o.binding=j.binding) and created_by=actor and title=title_value
        and starts_on=(command->>'oldDay')::date and starts_on=ends_on and recurrence='none'
        and command ?& array['oldStart','oldEnd']
        and starts_time is not distinct from (command->>'oldStart')::time
        and ends_time is not distinct from (command->>'oldEnd')::time
        and note is null and location is not distinct from place and document_id is null
        and responsible_member_id is not distinct from responsible for update;
      if not found or exists(select from public.calendar_event_attendees where event_id=target.id) then return null; end if;
    end if;
    if command->>'action'='delete' then
      delete from public.calendar_events where id=target.id;
      answer:='deleted';
    elsif exists(select from public.calendar_events where family_id=f and starts_on=d and starts_time is not distinct from start_at
      and lower(title)=lower(title_value) and id is distinct from target.id) then answer:='exists';
    elsif command->>'action'='create' then
      insert into public.calendar_events(family_id,title,location,starts_on,ends_on,starts_time,ends_time,all_day,recurrence,created_by,responsible_member_id)
        values(f,title_value,place,d,d,start_at,end_at,start_at is null,rhythm,actor,responsible) returning id into target.id;
      insert into public.wa_calendar_origins values(target.id,j.binding);
      answer:='created';
    elsif command->>'action'='move' then
      update public.calendar_events set starts_on=d,ends_on=d,all_day=(start_at is null),starts_time=start_at,ends_time=end_at where id=target.id;
      answer:='moved';
    else return null; end if;
  else return null; end if;
  update public.wa_jobs set calendar_cipher=null where id=s.id;
  update public.wa_jobs set calendar_result=answer where id=j.id;
  return answer;
exception when invalid_text_representation then
  return null;
end;
$$;
revoke all on function public.wa_calendar(bigint,uuid,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.wa_calendar(bigint,uuid,text,text,text,text,jsonb) to service_role;

-- Every readable upload now gets one message of its own. A question about the
-- file takes its place, and so does an answer that already carries a card.
create or replace function public.wa_release_files()
returns void language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_jobs j set waiting_key=null,waiting_body=null where j.waiting_key is not null
    and (j.phase='dead' or j.received_at<=now()-interval '24 hours' or not exists(
      select from public.wa_jobs s where s.id=coalesce(j.file_origin,j.id) and s.file_ref is not null
        and s.received_at>now()-interval '24 hours'));
  with ready as (
    select j.id, j.waiting_key, j.waiting_body, j.binding, j.grants, j.subject, j.received_at, s.id as source,
      (not j.failure_only or not exists(
        select from public.wa_jobs q where q.file_origin=s.id and q.phase='sent'
          and (q.waiting_key is not null or q.calendar_cipher is not null)
          and q.binding=j.binding and q.grants=j.grants and q.subject=j.subject
      )) as deliver
    from public.wa_jobs j
    join public.wa_jobs s on s.id=coalesce(j.file_origin,j.id) and s.binding=j.binding
      and s.subject=j.subject and s.grants=j.grants and s.phase='sent' and s.sent_digest is not null
    join public.documents d on d.id=s.file_ref
    join public.channel_connections c on c.id=j.binding and c.family_id=d.family_id
      and c.actor_id=d.uploaded_by and c.revoked_at is null and c.activated_at is not null
      and c.subject_digest=j.subject and c.grants=j.grants
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    where j.phase='sent' and j.sent_digest is not null and j.waiting_key is not null
      and d.status in ('confirmed','analyzed','failed')
      and least(j.received_at,s.received_at)>now()-interval '24 hours'
      -- A message that is still being answered may be about this file. Wait for
      -- it, or the same contents would arrive twice. Reminders queue far ahead.
      and not (j.failure_only and exists(
        select from public.wa_jobs q where q.subject=j.subject and q.id>s.id and q.research_parent is null
          and q.phase in ('inbox','outbox') and q.available_at<now()+interval '2 minutes'))
    order by j.id limit 25 for update of j skip locked
  ), queued as (
    insert into public.wa_jobs(event_key,payload,binding,grants,subject,received_at,file_origin)
      select waiting_key,waiting_body,binding,grants,subject,received_at,source from ready where deliver
    on conflict(event_key) do nothing returning event_key
  )
  update public.wa_jobs set waiting_key=null,waiting_body=null where id in (select id from ready);
end;
$$;
