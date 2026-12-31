\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  v timestamptz; d date:=(now() at time zone 'UTC')::date;
  g text[]:=array['tasks.read']; s text:=repeat('1',64); t text:=repeat('f',64);
begin
  assert not has_function_privilege('authenticated','public.wa_initiative_guard(uuid,timestamptz,date,text,text,text,text,text)','execute');
  assert not has_table_privilege('anon','public.wa_initiative_receipts','select');
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',repeat('a',64),g,g,now());
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  insert into public.wa_memory(binding,revision,sealed) values(b,gen_random_uuid(),'sealed');
  insert into public.wa_proactive_schedules(binding,morning_enabled,morning_time,timezone,sealed_recipient,last_inbound_at)
    values(b,true,to_char(now() at time zone 'UTC','HH24:MI'),'UTC','test',now())
    returning updated_at into v;
  set local role service_role;
  assert public.wa_initiative_guard(b,v,d,'morning','sealed','check');
  assert not public.wa_initiative_guard(b,v,d,'nudge','sealed','check');
  assert not public.wa_initiative_guard(b,v,d,'morning','outdated','reserve',s);
  assert not public.wa_initiative_guard(b,v,d,'morning','sealed','deliver',s,t);
  assert public.wa_initiative_guard(b,v,d,'morning','sealed','reserve',s);
  assert not public.wa_initiative_guard(b,v,d,'morning','sealed','reserve',s);
  for i in 2..4 loop
    assert public.wa_initiative_guard(b,v,d,'morning','sealed','reserve',repeat(i::text,64));
  end loop;
  assert not public.wa_initiative_guard(b,v,d,'morning','sealed','reserve',repeat('5',64));
  reset role;
  insert into public.wa_initiative_receipts(binding,local_day,lane,snapshot,topic,reserved_at)
    values(b,d-1,'nudge',s,t,now()-interval '1 day');
  set local role service_role;
  assert not public.wa_initiative_guard(b,v,d,'morning','sealed','deliver',s,t);
  assert public.wa_initiative_guard(b,v,d,'morning','sealed','deliver',s,repeat('e',64));
  assert not public.wa_proactive_claim(b,'morning',d,v);
  reset role;
  update public.wa_proactive_schedules set last_morning_day=null where binding=b returning updated_at into v;
  assert public.wa_initiative_guard(b,v,d,'morning','sealed','check');
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert not public.wa_initiative_guard(b,v,d,'morning','sealed','deliver',repeat('2',64),t);
  assert not exists(select from public.wa_initiative_receipts where binding=b);
  update public.user_consents set ai_data_sharing='granted' where user_id=a;
  assert not public.wa_initiative_guard(b,v,d,'morning','sealed','check');
end $$;
rollback;
