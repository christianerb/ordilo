alter table public.wa_reminders add column if not exists remaining jsonb not null default '[]';

create or replace function public.wa_series(job bigint,claim uuid,content text,items jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare item jsonb; last_due timestamptz; cutoff timestamptz;
begin
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 2 and 6 then return false; end if;
  select received_at+interval '23 hours' into cutoff from public.wa_jobs where id=job and lease=claim;
  if cutoff is null then return false; end if;
  for item in select jsonb_array_elements(items) loop
    if coalesce(item->>'key','') !~ '^[a-f0-9]{64}$' or coalesce(length(item->>'body'),0) not between 32 and 8192
      or item->>'due' is null or (item->>'due')::timestamptz>cutoff
      or (item->>'due')::timestamptz<coalesce(last_due+interval '10 minutes',now()+interval '30 seconds')
      then return false; end if;
    last_due:=(item->>'due')::timestamptz;
  end loop;
  if not public.wa_remind(job,claim,'prepare',content,(items->0->>'due')::timestamptz,items->0->>'key',items->0->>'body')
    then return false; end if;
  update public.wa_reminders set remaining=items-0 where source=job;
  return true;
end;
$$;
revoke all on function public.wa_series(bigint,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.wa_series(bigint,uuid,text,jsonb) to service_role;

create or replace function public.wa_release_reminders()
returns void language plpgsql security invoker set search_path='' as $$
begin
  -- Expired jobs must neither block the conversation nor be sent on retry.
  update public.wa_jobs j set phase='dead', payload=null, lease=null
    from public.wa_reminders r where r.next_key=j.event_key and j.phase='outbox'
      and r.send_at<=now() and j.available_at<=now();
  -- Advance only confirmed series, skipping expired occurrences without sending them.
  for i in 1..5 loop
    update public.wa_reminders r set send_at=(remaining->0->>'due')::timestamptz,
      next_key=remaining->0->>'key',sealed=remaining->0->>'body',remaining=remaining-0,queued=false
    where r.confirmed_by is not null and r.send_at<=now() and jsonb_array_length(remaining)>0
      and not exists(select from public.wa_jobs j where j.event_key=r.next_key and j.phase='outbox');
    exit when not found;
  end loop;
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
