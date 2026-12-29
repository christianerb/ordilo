-- Tell the sender about every unclear or expired delivery. A request itself
-- never leaves after 24 hours, only the sender's status may follow later.
-- A report is reserved for the outcome its worker has read. The default keeps
-- calls from the previous release working while this one is rolled out.
drop function if exists public.wa_partner_claim(text,boolean,text,timestamptz,boolean);
create or replace function public.wa_partner_claim(
  ticket_key text, reporting boolean, cipher text, version_at timestamptz, use_template boolean, outcome text default null
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_partner_outbox o
  set state=case when reporting then o.state else 'sending' end,
    template=case when reporting then o.template else use_template end, report=false,
    -- The schedule below measures from here whether a worker died mid-send.
    due=case when reporting then o.due else now() end
  from public.wa_proactive_current v,public.channel_connections a,public.channel_connections b,
       public.family_memberships m,public.user_consents u
  where o.ticket=ticket_key and o.due<=now()
    and o.created_at>now()-case when reporting then interval '48 hours' else interval '24 hours' end
    and ((reporting and o.report and (outcome is null or o.state=outcome)) or (not reporting and o.state='waiting'))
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

-- Accept receipts as long as an outcome can be reported. A request sent just
-- before its deadline must not stay unclear when Meta answers afterwards.
create or replace function public.wa_partner_receipt(
  ticket_key text, recipient text, sent text, delivered boolean
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_partner_outbox o set state=case when delivered then 'delivered' else 'failed' end,
    sent_digest=sent,report=true,due=now()
  where o.ticket=ticket_key and o.recipient_digest=recipient and (o.sent_digest is null or o.sent_digest=sent)
    and o.state in ('sending','accepted','unknown') and o.created_at>now()-interval '48 hours';
  return found;
end $$;

revoke all on function public.wa_partner_claim(text,boolean,text,timestamptz,boolean,text),
  public.wa_partner_receipt(text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.wa_partner_claim(text,boolean,text,timestamptz,boolean,text),
  public.wa_partner_receipt(text,text,text,boolean) to service_role;

create or replace function public.wa_cancel_partner_delivery()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='wa_proactive_schedules' then
    -- Turning off one's own hints must not withdraw requests sent to others.
    delete from public.wa_partner_outbox where destination=old.binding;
    update public.wa_partner_outbox set report=false where origin=old.binding and report;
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

-- Each update leaves its source state, so an outcome is announced only once.
select cron.schedule('ordilo-wa-partner','* * * * *',$job$
  delete from public.wa_partner_outbox where created_at<=now()-interval '14 days';
  update public.wa_partner_outbox set state='failed',report=true,due=now()
    where state='waiting' and created_at<=now()-interval '24 hours';
  update public.wa_partner_outbox set state='unknown',report=true,due=now()
    where state='sending' and due<=now()-interval '10 minutes';
  select public.invoke_scheduled_endpoint('/api/whatsapp/recovery','POST')
  where exists(select from public.wa_partner_outbox where due<=now()
    and (state='waiting' and created_at>now()-interval '24 hours' or report and created_at>now()-interval '48 hours'));
$job$);
