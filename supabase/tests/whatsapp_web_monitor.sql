\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read']; challenge uuid:=gen_random_uuid(); n bigint; version uuid;
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  assert not has_table_privilege('authenticated','public.wa_personal_sources','select');
  assert not has_function_privilege('authenticated','public.wa_source_edit(uuid,uuid,text,text,uuid,text)','execute');
  assert public.wa_source_edit(a,b,'begin','gmail',challenge) is null;
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert not has_table_privilege('authenticated','public.wa_activity','select');
  assert not has_function_privilege('anon','public.wa_read_activity(bigint,uuid,boolean)','execute');
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,phase,calendar_cipher)
    values('first',h,b,now(),now()+interval '60 seconds',challenge,g,'outbox','private') returning id into n;
  assert public.wa_finish(n,challenge,'sent','receipt');
  delete from public.wa_jobs where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('ask',h,b,now(),now()+interval '60 seconds',challenge,g) returning id into n;
  assert not has_table_privilege('authenticated','public.wa_web_monitor','select');
  assert public.wa_monitor(b,a,'start',h,null,n,gen_random_uuid()) is null;
  assert public.wa_monitor(b,gen_random_uuid(),'start',h,null,n,challenge) is null;
  version:=(public.wa_monitor(b,a,'start',h,null,n,challenge)->>'revision')::uuid;
  assert version is not null;
  assert public.wa_monitor(b,a,'start',h,null,n,challenge) is null;
  assert public.wa_monitor(b,a,'valid',null,version,n,challenge) is not null;
  assert public.wa_monitor(b,a,'poll') is null;
  insert into public.wa_proactive_schedules(binding,morning_enabled) values(b,true)
    on conflict(binding) do update set morning_enabled=true;
  assert public.wa_monitor(b,a,'poll')->>'sealed'=h;
  assert public.wa_monitor(b,a,'checkpoint',h,version) is not null;
  assert public.wa_monitor(b,a,'checkpoint',h,version) is null;
  assert public.wa_monitor(b,a,'stop',null,null,n,challenge)='{}'::jsonb;
  assert public.wa_monitor(b,a,'checkpoint',h,version) is null;
  assert public.wa_monitor(b,a,'start',h,null,n,challenge) is not null;
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert not exists(select from public.wa_web_monitor where binding=b);
end $$;
rollback;
