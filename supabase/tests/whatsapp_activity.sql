\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read']; challenge uuid:=gen_random_uuid(); n bigint;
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
  assert public.wa_read_activity(n,gen_random_uuid(),true) is null;
  assert public.wa_read_activity(n,challenge,false)#>>'{items,0,kind}'='calendar';
  assert public.wa_read_activity(n,challenge,false)::text not like '%private%';
  assert public.wa_read_activity(n,challenge,true)='{"items":[]}'::jsonb;
  insert into public.wa_activity(binding,event_id,kind) values(b,3,'file');
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert not exists(select from public.wa_activity where binding=b);
end $$;
rollback;
