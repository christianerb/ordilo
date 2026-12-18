-- Delivery, not queue creation, records the welcome. Job cleanup must not undo it.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid();
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert not has_table_privilege('authenticated','public.wa_introduced','select');
  assert not has_function_privilege('anon','public.wa_welcome_outbox(bigint,uuid,text,text,uuid,uuid)','execute');
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('intro',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_welcome_outbox(n,l,'cipher','ctx',a,f);
  assert not exists(select from public.wa_introduced where binding=b);
  update public.wa_jobs set phase='sent',sent_digest=repeat('a',64),lease=null where id=n;
  delete from public.wa_jobs where id=n;
  assert exists(select from public.wa_introduced where binding=b);
end $$;
rollback;
