-- Optional one-off reminders. No recipient or message in plaintext.
create table if not exists public.wa_reminders (
  source bigint primary key references public.wa_jobs(id) on delete cascade,
  binding uuid not null references public.channel_connections(id) on delete cascade,
  send_at timestamptz not null,
  next_key text unique not null,
  sealed text not null,
  confirmed_by bigint unique references public.wa_jobs(id) on delete cascade,
  queued boolean not null default false
);
alter table public.wa_reminders enable row level security;
alter table public.wa_reminders force row level security;
revoke all on public.wa_reminders from public,anon,authenticated;
grant select,insert,update,delete on public.wa_reminders to service_role;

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
  delete from public.wa_reminders where send_at<now()-interval '30 minutes';
  with ready as (
    select r.source,r.next_key,r.sealed,s.binding,s.grants,s.subject,s.received_at
    from public.wa_reminders r join public.wa_jobs s on s.id=r.source
    join public.wa_jobs ack on ack.id=r.confirmed_by and ack.phase='sent' and ack.sent_digest is not null
    join public.channel_connections c on c.id=r.binding and c.grants=s.grants and c.subject_digest=s.subject
      and c.revoked_at is null and c.activated_at is not null
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    where not r.queued and r.send_at<=now() and s.received_at>now()-interval '24 hours'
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
      (r.source=j.id and r.confirmed_by is null and r.send_at>now() and j.received_at>now()-interval '15 minutes')
      or (r.confirmed_by=j.id and not r.queued and r.send_at>now()-interval '30 minutes')
      or (r.next_key=j.event_key and r.queued and r.send_at between now()-interval '30 minutes' and now()))
    join public.channel_connections c on c.id=r.binding
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    where j.id=job and j.phase='outbox' and public.wa_authority(job,claim) is not null);
$$;

create or replace function public.wa_clear_reminders()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='channel_connections' then
    if (old.actor_id,old.family_id,old.subject_digest,old.grants,old.activated_at,old.revoked_at)
      is not distinct from (new.actor_id,new.family_id,new.subject_digest,new.grants,new.activated_at,new.revoked_at)
      then return null; end if;
    delete from public.wa_reminders where binding=old.id;
  elsif tg_table_name='family_memberships' then
    if tg_op='UPDATE' and (old.role,old.family_id,old.user_id) is not distinct from (new.role,new.family_id,new.user_id)
      then return null; end if;
    delete from public.wa_reminders m using public.channel_connections c
      where m.binding=c.id and c.actor_id=old.user_id and c.family_id=old.family_id;
  else
    if tg_op='UPDATE' and old.ai_data_sharing is not distinct from new.ai_data_sharing then return null; end if;
    delete from public.wa_reminders m using public.channel_connections c where m.binding=c.id and c.actor_id=old.user_id;
  end if;
  return null;
end;
$$;
drop trigger if exists wa_clear_reminders_binding on public.channel_connections;
create trigger wa_clear_reminders_binding after update of actor_id,family_id,subject_digest,grants,activated_at,revoked_at
  on public.channel_connections for each row execute function public.wa_clear_reminders();
drop trigger if exists wa_clear_reminders_consent on public.user_consents;
create trigger wa_clear_reminders_consent after update of ai_data_sharing or delete
  on public.user_consents for each row execute function public.wa_clear_reminders();
drop trigger if exists wa_clear_reminders_role on public.family_memberships;
create trigger wa_clear_reminders_role after update of role,family_id,user_id or delete
  on public.family_memberships for each row execute function public.wa_clear_reminders();
revoke all on function public.wa_remind(bigint,uuid,text,text,timestamptz,text,text,text,text),
  public.wa_release_reminders(),public.wa_reminder_active(bigint,uuid),public.wa_clear_reminders()
  from public,anon,authenticated;
grant execute on function public.wa_remind(bigint,uuid,text,text,timestamptz,text,text,text,text),
  public.wa_release_reminders(),public.wa_reminder_active(bigint,uuid) to service_role;
select cron.schedule('ordilo-wa-reminders','* * * * *','select public.wa_release_reminders()');
