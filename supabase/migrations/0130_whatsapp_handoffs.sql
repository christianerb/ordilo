-- Support partner handoffs via WhatsApp:
-- 1. Allow optional assigned_to (family_members.id) in channel_tasks create/update proposals.
-- 2. Allow optional responsibleMemberId (family_members.id) in wa_calendar create/lookup/move/delete.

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
  elsif jsonb_typeof(v) is distinct from 'object' or v='{}' or v-array['title','due_date','assigned_to'] <> '{}'
     or (operation='tasks.create' and not (v ? 'title'))
     or (v ? 'title' and (jsonb_typeof(v->'title') <> 'string' or length(btrim(v->>'title')) not between 1 and 200))
     or (v->>'due_date' is not null and (v->>'due_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (v->>'due_date')::date is null))
     or (v ? 'assigned_to' and jsonb_typeof(v->'assigned_to') not in ('string','null'))
     or (t.recurrence<>'none' and v->'due_date'='null') then
    return '{"error":"INVALID_INPUT"}';
  end if;
  if v->>'assigned_to' is not null then
    perform 1 from public.family_members where family_id=c.family_id and id=(v->>'assigned_to')::uuid for share;
    if not found then return '{"error":"INVALID_INPUT"}'; end if;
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

create or replace function public.wa_calendar(job bigint,claim uuid,operation text,
  source_key text default null,reply_to text default null,cipher text default null,command jsonb default null)
returns text language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs; s public.wa_jobs; a jsonb; f uuid; actor uuid; answer text;
  title_value text; d date; start_at time; end_at time; rhythm text;
  responsible uuid; target public.calendar_events;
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
        to_char(e.ends_time,'HH24:MI') as "end",e.responsible_member_id as "responsibleMemberId"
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
    responsible:=nullif(command->>'responsibleMemberId','')::uuid;
    if title_value is null or length(trim(title_value)) not between 1 and 160 or d is null
      or start_at is null or end_at is null or end_at<=start_at or rhythm is null
      or rhythm not in ('none','weekly','biweekly','monthly','yearly') then return null; end if;
    if responsible is not null then
      perform 1 from public.family_members where family_id=f and id=responsible for share;
      if not found then return null; end if;
    end if;
    if command->>'action' in ('move','delete') then
      select * into target from public.calendar_events where id=(command->>'id')::uuid
        and family_id=f and exists(select from public.wa_calendar_origins o where o.event_id=calendar_events.id and o.binding=j.binding) and created_by=actor and title=title_value
        and starts_on=(command->>'oldDay')::date and starts_on=ends_on and recurrence='none'
        and not all_day and starts_time=(command->>'oldStart')::time and ends_time=(command->>'oldEnd')::time
        and note is null and location is null and document_id is null
        and responsible_member_id is not distinct from responsible for update;
      if not found or exists(select from public.calendar_event_attendees where event_id=target.id) then return null; end if;
    end if;
    if command->>'action'='delete' then
      delete from public.calendar_events where id=target.id;
      answer:='deleted';
    elsif exists(select from public.calendar_events where family_id=f and starts_on=d and starts_time=start_at
      and lower(title)=lower(title_value) and id is distinct from target.id) then answer:='exists';
    elsif command->>'action'='create' then
      insert into public.calendar_events(family_id,title,starts_on,ends_on,starts_time,ends_time,all_day,recurrence,created_by,responsible_member_id)
        values(f,title_value,d,d,start_at,end_at,false,rhythm,actor,responsible) returning id into target.id;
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
exception when invalid_text_representation then
  return null;
end;
$$;
revoke all on function public.wa_calendar(bigint,uuid,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.wa_calendar(bigint,uuid,text,text,text,text,jsonb) to service_role;
