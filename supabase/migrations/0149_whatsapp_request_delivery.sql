-- Delivery metadata only. The request, people and addresses stay in the
-- existing encrypted stores. A withdrawn request no longer resolves.
create table if not exists public.wa_partner_outbox (
  ticket text primary key check (length(ticket)=64),
  origin uuid not null references public.channel_connections(id) on delete cascade,
  destination uuid references public.channel_connections(id) on delete cascade,
  recipient_digest text,
  state text not null check (state in ('waiting','sending','accepted','delivered','failed','unknown')),
  template boolean not null default false,
  sent_digest text unique,
  created_at timestamptz not null default now(),
  due timestamptz not null default now(),
  report boolean not null default false
);
alter table public.wa_partner_outbox enable row level security;
alter table public.wa_partner_outbox force row level security;
revoke all on public.wa_partner_outbox from public,anon,authenticated;
grant select,insert,update,delete on public.wa_partner_outbox to service_role;
create index if not exists wa_partner_due on public.wa_partner_outbox(due) where state='waiting' or report;

-- Commit the encrypted family update, the sender's reply and the pending
-- notification in one transaction. Never enroll someone retroactively.
create or replace function public.wa_partner_save(
  job bigint, claim uuid, expected uuid, sealed_value text, content text,
  expected_family uuid, family_sealed text, target uuid, ticket_key text, asking boolean
) returns boolean language plpgsql security invoker set search_path='' as $$
declare src public.channel_connections; dest uuid; recipient text;
begin
  select c.* into src from public.channel_connections c join public.wa_jobs j on j.binding=c.id
    where j.id=job and j.lease=claim;
  if not found or target=src.actor_id or (asking and not ('tasks.propose'=any(src.grants)))
    or family_sealed is null then return false; end if;
  if not public.wa_memory_save(job,claim,expected,sealed_value,content,expected_family,family_sealed,true)
    then return false; end if;
  select (array_agg(c.id))[1], (array_agg(c.subject_digest))[1] into dest,recipient
  from public.channel_connections c
  join public.wa_proactive_schedules s on s.binding=c.id and s.nudges_enabled and s.sealed_recipient is not null
  join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
  join public.family_memberships m on m.family_id=c.family_id and m.user_id=c.actor_id and m.role in ('owner','adult')
  where c.channel='whatsapp' and c.actor_id=target and c.family_id=src.family_id
    and c.activated_at is not null and c.revoked_at is null and 'tasks.read'=any(c.grants)
  having count(*)=1;
  insert into public.wa_partner_outbox(ticket,origin,destination,recipient_digest,state)
  values(ticket_key,src.id,dest,recipient,case when dest is null then 'failed' else 'waiting' end);
  return true;
end $$;

-- Recheck both participants, the exact memory version and the recipient's
-- current schedule. Only one worker may cross this boundary per dispatch.
create or replace function public.wa_partner_claim(
  ticket_key text, reporting boolean, cipher text, version_at timestamptz, use_template boolean
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_partner_outbox o
  set state=case when reporting then o.state else 'sending' end,
    template=case when reporting then o.template else use_template end, report=false
  from public.wa_proactive_current v,public.channel_connections a,public.channel_connections b,
       public.family_memberships m,public.user_consents u
  where o.ticket=ticket_key and o.created_at>now()-interval '24 hours' and o.due<=now()
    and ((reporting and o.report) or (not reporting and o.state='waiting'))
    and a.id=o.origin and b.id=o.destination and b.subject_digest=o.recipient_digest
    and a.family_id=b.family_id and a.family_id=v.family_id
    and a.revoked_at is null and b.revoked_at is null and a.activated_at is not null and b.activated_at is not null
    and 'tasks.read'=any(a.grants) and 'tasks.read'=any(b.grants)
    and m.family_id=a.family_id and m.user_id=case when reporting then b.actor_id else a.actor_id end
    and m.role in ('owner','adult') and u.user_id=m.user_id and u.ai_data_sharing='granted'
    and v.binding=case when reporting then a.id else b.id end and v.nudges_enabled
    and v.updated_at=version_at and v.family_sealed=cipher
    and case when v.quiet_start<=v.quiet_end
      then (now() at time zone v.timezone)::time<v.quiet_start::time or (now() at time zone v.timezone)::time>=v.quiet_end::time
      else (now() at time zone v.timezone)::time>=v.quiet_end::time and (now() at time zone v.timezone)::time<v.quiet_start::time end;
  return found;
end $$;

-- Only the signature-verified Meta webhook can promote acceptance to delivery.
-- The callback ticket also covers the interval before the HTTP response arrives.
create or replace function public.wa_partner_receipt(
  ticket_key text, recipient text, sent text, delivered boolean
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_partner_outbox o set state=case when delivered then 'delivered' else 'failed' end,
    sent_digest=sent,report=true,due=now()
  where o.ticket=ticket_key and o.recipient_digest=recipient and (o.sent_digest is null or o.sent_digest=sent)
    and o.state in ('sending','accepted','unknown') and o.created_at>now()-interval '24 hours';
  return found;
end $$;

revoke all on function public.wa_partner_save(bigint,uuid,uuid,text,text,uuid,text,uuid,text,boolean),
  public.wa_partner_claim(text,boolean,text,timestamptz,boolean),
  public.wa_partner_receipt(text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.wa_partner_save(bigint,uuid,uuid,text,text,uuid,text,uuid,text,boolean),
  public.wa_partner_claim(text,boolean,text,timestamptz,boolean),
  public.wa_partner_receipt(text,text,text,boolean) to service_role;

-- A consent withdrawal cancels work even if consent is restored before morning.
create or replace function public.wa_cancel_partner_delivery()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='wa_proactive_schedules' then
    delete from public.wa_partner_outbox where destination=old.binding or origin=old.binding;
  elsif tg_table_name='user_consents' then
    if tg_op='UPDATE' and old.ai_data_sharing is not distinct from new.ai_data_sharing then return null; end if;
    delete from public.wa_partner_outbox o using public.channel_connections c
      where c.actor_id=old.user_id and c.id in (o.origin,o.destination);
  elsif tg_table_name='family_memberships' then
    if tg_op='UPDATE' and old.role is not distinct from new.role then return null; end if;
    delete from public.wa_partner_outbox o using public.channel_connections c
      where c.actor_id=old.user_id and c.family_id=old.family_id and c.id in (o.origin,o.destination);
  else
    delete from public.wa_partner_outbox where destination=old.id or origin=old.id;
  end if;
  return null;
end $$;
revoke all on function public.wa_cancel_partner_delivery() from public,anon,authenticated;
drop trigger if exists wa_cancel_partner_schedule on public.wa_proactive_schedules;
create trigger wa_cancel_partner_schedule after update of nudges_enabled on public.wa_proactive_schedules
  for each row when (old.nudges_enabled and not new.nudges_enabled) execute function public.wa_cancel_partner_delivery();
drop trigger if exists wa_cancel_partner_schedule_delete on public.wa_proactive_schedules;
create trigger wa_cancel_partner_schedule_delete after delete on public.wa_proactive_schedules
  for each row execute function public.wa_cancel_partner_delivery();
drop trigger if exists wa_cancel_partner_consent on public.user_consents;
create trigger wa_cancel_partner_consent after update of ai_data_sharing or delete on public.user_consents
  for each row execute function public.wa_cancel_partner_delivery();
drop trigger if exists wa_cancel_partner_membership on public.family_memberships;
create trigger wa_cancel_partner_membership after update of role or delete on public.family_memberships
  for each row execute function public.wa_cancel_partner_delivery();
drop trigger if exists wa_cancel_partner_channel on public.channel_connections;
create trigger wa_cancel_partner_channel after update of grants,actor_id,family_id,subject_digest,revoked_at,activated_at
  on public.channel_connections for each row
  when ((old.grants,old.actor_id,old.family_id,old.subject_digest,old.revoked_at,old.activated_at)
    is distinct from (new.grants,new.actor_id,new.family_id,new.subject_digest,new.revoked_at,new.activated_at))
  execute function public.wa_cancel_partner_delivery();

select cron.schedule('ordilo-wa-partner','* * * * *',$job$
  delete from public.wa_partner_outbox where created_at<=now()-interval '14 days';
  update public.wa_partner_outbox set state='failed',report=false where state='waiting' and created_at<=now()-interval '24 hours';
  select public.invoke_scheduled_endpoint('/api/whatsapp/recovery','POST')
  where exists(select from public.wa_partner_outbox where (state='waiting' or report)
    and due<=now() and created_at>now()-interval '24 hours');
$job$);
