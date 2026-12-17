create or replace function public.wa_remind(job bigint,claim uuid,operation text,content text,
  due_at timestamptz default null,next_event text default null,body text default null,
  original text default null,reply_to text default null)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs; r public.wa_reminders;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox' for update;
  if not found or content is null or public.wa_authority(job,claim) is null then return false; end if;
  perform 1 from public.channel_connections c join public.user_consents u on u.user_id=c.actor_id
    where c.id=j.binding and u.ai_data_sharing='granted' for share of c,u;
  if not found or public.wa_authority(job,claim) is null then return false; end if;
  if operation='prepare' then
    if due_at is null or due_at<=now() or due_at>j.received_at+interval '23 hours'
       or next_event is null or next_event !~ '^[a-f0-9]{64}$' or body is null or length(body) not between 1 and 8192
       then return false; end if;
    insert into public.wa_reminders(source,binding,send_at,next_key,sealed)
      values(j.id,j.binding,due_at,next_event,body);
  elsif operation in ('confirm','cancel') then
    select m.* into r from public.wa_reminders m join public.wa_jobs s on s.id=m.source
      where s.id<job and s.binding=j.binding and s.subject=j.subject and s.grants=j.grants and s.phase='sent'
        and s.event_key=original and s.sent_digest=reply_to and s.received_at>now()-interval '15 minutes'
        and m.confirmed_by is null and m.send_at>now() for update of m;
    if not found then return false; end if;
    if operation='confirm' then
      if r.send_at<=clock_timestamp()+interval '30 seconds' then return false; end if;
      update public.wa_reminders set confirmed_by=job where source=r.source;
    else
      delete from public.wa_reminders where source=r.source;
    end if;
  else return false;
  end if;
  if not public.wa_finish(job,claim,'outbox',content) then raise exception 'Lost reminder lease'; end if;
  return true;
end;
$$;

create or replace function public.wa_release_reminders()
returns void language plpgsql security invoker set search_path='' as $$
begin
  -- Expired jobs must neither block the conversation nor be sent on retry.
  update public.wa_jobs j set phase='dead', payload=null, lease=null
    from public.wa_reminders r where r.next_key=j.event_key and j.phase='outbox'
      and r.send_at<=now() and j.available_at<=now();
  delete from public.wa_reminders where send_at<=now() and not exists (
    select from public.wa_jobs j where j.event_key=wa_reminders.next_key and j.phase='outbox');
  with ready as (
    select r.source,r.next_key,r.sealed,s.binding,s.grants,s.subject,s.received_at
    from public.wa_reminders r join public.wa_jobs s on s.id=r.source
    join public.wa_jobs ack on ack.id=r.confirmed_by and ack.phase='sent' and ack.sent_digest is not null
    join public.channel_connections c on c.id=r.binding and c.grants=s.grants and c.subject_digest=s.subject
      and c.revoked_at is null and c.activated_at is not null
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    where not r.queued and r.send_at>now() and r.send_at<=now()+interval '30 seconds' and s.received_at>now()-interval '24 hours'
    order by r.send_at limit 25 for update of r skip locked
  ), queued as (
    insert into public.wa_jobs(event_key,payload,binding,grants,subject,received_at,phase)
      select next_key,sealed,binding,grants,subject,received_at,'outbox' from ready
    on conflict(event_key) do nothing returning event_key
  )
  update public.wa_reminders set queued=true,sealed='' where source in (select source from ready);
end;
$$;

create or replace function public.wa_reminder_active(job bigint,claim uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select from public.wa_jobs j join public.wa_reminders r on r.binding=j.binding and (
      (r.source=j.id and r.confirmed_by is null and r.send_at>now()+interval '30 seconds' and j.received_at>now()-interval '15 minutes')
      or (r.confirmed_by=j.id and not r.queued and r.send_at>now())
      or (r.next_key=j.event_key and r.queued and r.send_at>now() and r.send_at<=now()+interval '30 seconds'))
    join public.channel_connections c on c.id=r.binding
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    where j.id=job and j.phase='outbox' and public.wa_authority(job,claim) is not null);
$$;


-- Time-sensitive sends may pass unrelated work, but use the same lease and
-- authorization checks as the normal worker. Never hand this route inbox jobs.
create or replace function public.wa_claim_reminder()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs;
begin
  select a.* into j from public.wa_jobs a
    join public.wa_reminders r on r.next_key=a.event_key and r.binding=a.binding
    where r.queued and r.send_at>now() and r.send_at<=now()+interval '30 seconds'
      and a.phase='outbox' and a.available_at<=now() and a.attempts<4
      and a.received_at>now()-interval '24 hours'
    order by r.send_at,a.id limit 1 for update of a skip locked;
  if not found then return null; end if;
  update public.wa_jobs set attempts=attempts+1,lease=gen_random_uuid(),available_at=now()+interval '90 seconds'
    where id=j.id returning * into j;
  return to_jsonb(j);
end;
$$;
revoke all on function public.wa_claim_reminder() from public,anon,authenticated;
grant execute on function public.wa_claim_reminder() to service_role;

-- Wake the dedicated worker only while an eligible send is waiting.
select cron.schedule('ordilo-wa-reminders','10 seconds',$job$
  select public.wa_release_reminders();
  select public.invoke_scheduled_endpoint('/api/whatsapp/reminders','POST')
    where exists(select from public.wa_reminders r join public.wa_jobs j on j.event_key=r.next_key
      where r.queued and r.send_at>now() and r.send_at<=now()+interval '30 seconds'
        and j.phase='outbox' and j.available_at<=now() and j.attempts<4);
$job$);

-- Include the authoritative cutoff even for previously sealed reminders.
create or replace function public.wa_reminder_deadline(job bigint,claim uuid)
returns timestamptz language sql stable security invoker set search_path='' as $$
  select case when r.source=j.id then least(r.send_at-interval '30 seconds',j.received_at+interval '15 minutes')
    else r.send_at end from public.wa_jobs j join public.wa_reminders r on r.binding=j.binding
    and (r.source=j.id or r.confirmed_by=j.id or r.next_key=j.event_key)
    where j.id=job and public.wa_reminder_active(job,claim);
$$;
revoke all on function public.wa_reminder_deadline(bigint,uuid) from public,anon,authenticated;
grant execute on function public.wa_reminder_deadline(bigint,uuid) to service_role;
