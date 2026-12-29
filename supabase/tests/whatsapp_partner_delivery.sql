\set ON_ERROR_STOP on
begin;
-- Run the installed schedule without any network request.
create or replace function public.invoke_scheduled_endpoint(p_path text,p_method text default 'GET')
returns bigint language plpgsql as $$
begin
  assert p_path='/api/whatsapp/recovery' and p_method='POST';
  return 42;
end $$;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); f uuid:=gen_random_uuid();
  x uuid:=gen_random_uuid(); y uuid:=gen_random_uuid(); l uuid:=gen_random_uuid();
  g text[]:=array['tasks.read','tasks.propose']; n bigint; v timestamptz;
  t text:=repeat('d',64); h text:=repeat('a',64); other text:=repeat('b',64);
  fresh text:=repeat('1',64); expired text:=repeat('2',64); stuck text:=repeat('3',64);
  sending text:=repeat('4',64); ancient text:=repeat('5',64); cmd text; result bigint; vx timestamptz;
begin
  assert not has_table_privilege('authenticated','public.wa_partner_outbox','select');
  assert not has_function_privilege('anon','public.wa_partner_receipt(text,text,text,boolean)','execute');
  insert into auth.users(id) values(a),(b);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.family_memberships(family_id,user_id,role) values(f,b,'adult');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(x,f,a,'whatsapp','Anna',h,g,g,now()),(y,f,b,'whatsapp','Ben',other,g,g,now());
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted'),(b,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  insert into public.wa_proactive_schedules(binding,nudges_enabled,sealed_recipient,quiet_start,quiet_end,timezone)
    values(y,true,'recipient','00:00','00:00','UTC') returning updated_at into v;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('request',h,x,now(),now()+interval '60 seconds',l,g) returning id into n;
  set local role service_role;
  assert public.wa_partner_save(n,l,null,'personal','reply',null,'shared',b,t,true);
  assert not public.wa_partner_save(n,l,null,'personal','reply',null,'shared',b,t,true);
  assert (select state='waiting' and destination=y from public.wa_partner_outbox where ticket=t);
  assert not public.wa_partner_claim(t,false,'stale',v,false);
  assert not public.wa_partner_claim(t,false,'shared',v-interval '1 second',false);
  update public.wa_proactive_schedules set quiet_start=to_char(now() at time zone 'UTC','HH24:MI'),
    quiet_end=to_char((now() at time zone 'UTC')+interval '2 hours','HH24:MI') where binding=y;
  assert not public.wa_partner_claim(t,false,'shared',v,false);
  update public.wa_proactive_schedules set quiet_start='00:00', quiet_end='00:00' where binding=y;
  update public.wa_partner_outbox set due=now()-interval '1 hour' where ticket=t;
  assert public.wa_partner_claim(t,false,'shared',v,false);
  assert (select state='sending' and due=now() from public.wa_partner_outbox where ticket=t);
  assert not public.wa_partner_claim(t,false,'shared',v,false);
  assert not public.wa_partner_receipt(t,h,'sent',true);
  assert public.wa_partner_receipt(t,other,'sent',true);
  assert not public.wa_partner_receipt(t,other,'sent',false);
  assert (select state='delivered' and report from public.wa_partner_outbox where ticket=t);
  assert not public.wa_partner_claim(t,true,'shared',v,false);
  insert into public.wa_proactive_schedules(binding,nudges_enabled,sealed_recipient,quiet_start,quiet_end)
    values(x,true,'origin','00:00','00:00') returning updated_at into v;
  update public.user_consents set ai_data_sharing='granted' where user_id=a;
  update public.channel_connections set grants=g where id=y;
  assert public.wa_partner_claim(t,true,'shared',v,false);
  assert not public.wa_partner_claim(t,true,'shared',v,false);
  update public.wa_proactive_schedules set nudges_enabled=false where binding=y;
  assert not exists(select from public.wa_partner_outbox where ticket=t);

  -- Expired and abandoned deliveries reach the sender once and are never resent.
  update public.wa_proactive_schedules set nudges_enabled=true where binding=y returning updated_at into v;
  select updated_at into vx from public.wa_proactive_schedules where binding=x;
  insert into public.wa_partner_outbox(ticket,origin,destination,recipient_digest,state,created_at,due) values
    (fresh,x,y,other,'waiting',now()-interval '23 hours',now()+interval '1 hour'),
    (expired,x,y,other,'waiting',now()-interval '25 hours',now()+interval '1 hour'),
    (stuck,x,y,other,'sending',now()-interval '23 hours',now()-interval '11 minutes'),
    (sending,x,y,other,'sending',now()-interval '23 hours',now()-interval '9 minutes'),
    (ancient,x,y,other,'failed',now()-interval '49 hours',now());
  update public.wa_partner_outbox set report=true where ticket=ancient;
  assert not public.wa_partner_claim(ancient,true,'shared',vx,false);
  delete from public.wa_partner_outbox where ticket=ancient;
  update public.wa_partner_outbox set due=now() where ticket=expired;
  assert not public.wa_partner_claim(expired,false,'shared',v,false);
  reset role;
  select command into strict cmd from cron.job where jobname='ordilo-wa-partner' and active;
  execute cmd into result;
  assert result=42;
  assert (select state='waiting' and not report from public.wa_partner_outbox where ticket=fresh);
  assert (select state='sending' and not report from public.wa_partner_outbox where ticket=sending);
  assert (select state='failed' and report and due=now() from public.wa_partner_outbox where ticket=expired);
  assert (select state='unknown' and report and due=now() from public.wa_partner_outbox where ticket=stuck);
  set local role service_role;
  assert not public.wa_partner_claim(expired,false,'shared',v,false);
  assert not public.wa_partner_claim(stuck,false,'shared',v,false);
  assert public.wa_partner_claim(expired,true,'shared',vx,false);
  -- Only the outcome a worker has read can be reserved.
  assert not public.wa_partner_claim(stuck,true,'shared',vx,false,'delivered');
  assert public.wa_partner_claim(stuck,true,'shared',vx,false,'unknown');
  reset role;
  execute cmd into result;
  assert result is null;
  assert not exists(select from public.wa_partner_outbox where report);
  set local role service_role;
  -- A late receipt settles the unclear send. Nothing can take that back.
  update public.wa_partner_outbox set created_at=now()-interval '25 hours' where ticket=stuck;
  assert public.wa_partner_receipt(stuck,other,'late',true);
  assert not public.wa_partner_receipt(stuck,other,'late',false);
  reset role;
  execute cmd into result;
  assert result=42;
  assert (select state='delivered' and report from public.wa_partner_outbox where ticket=stuck);
  set local role service_role;

  -- Turning off or losing one's own hints keeps requests sent to others.
  update public.wa_proactive_schedules set nudges_enabled=false where binding=x;
  assert (select count(*)=4 and not bool_or(report) from public.wa_partner_outbox where origin=x);
  assert (select state='waiting' from public.wa_partner_outbox where ticket=fresh);
  update public.wa_partner_outbox set report=true where ticket=stuck;
  delete from public.wa_proactive_schedules where binding=x;
  assert (select count(*)=4 and not bool_or(report) from public.wa_partner_outbox where origin=x);
  delete from public.wa_proactive_schedules where binding=y;
  assert not exists(select from public.wa_partner_outbox where destination=y);
end $$;
rollback;
