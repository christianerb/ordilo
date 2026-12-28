\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); f uuid:=gen_random_uuid();
  x uuid:=gen_random_uuid(); y uuid:=gen_random_uuid(); l uuid:=gen_random_uuid();
  g text[]:=array['tasks.read','tasks.propose']; n bigint; v timestamptz;
  t text:=repeat('d',64); h text:=repeat('a',64); other text:=repeat('b',64);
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
  assert public.wa_partner_claim(t,false,'shared',v,false);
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
end $$;
rollback;
