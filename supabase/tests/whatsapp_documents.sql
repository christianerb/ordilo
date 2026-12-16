-- Run only against an isolated, migrated test database.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  assert not has_function_privilege('authenticated','public.wa_file_context(bigint,uuid,text)','execute');
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('first',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert not public.wa_file_edit(n,l,'offer',null,null,'sealed',null,null,null);
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert public.wa_file_edit(n,l,'offer',null,null,'sealed',null,null,null);
  update public.wa_jobs set phase='sent',sent_digest='offer' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('second',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_file_context(n,l,'foreign') is null;
  assert public.wa_file_context(n,l,'offer')->>'offer'='sealed';
  assert not public.wa_file_edit(n,l,'cancel','first','foreign',null,null,null,null);
  assert public.wa_file_edit(n,l,'save','first','offer',null,v,f||'/'||v||'/WhatsApp.pdf','application/pdf');
  assert public.wa_file_context(n,l,'offer')->>'source'='second';
  assert not public.wa_file_edit(n,l,'save','first','offer',null,v,'invalid','application/pdf');
  assert (select count(*)=1 from public.processing_jobs where document_id=v and job_type='ocr');
  update public.wa_jobs set phase='sent',sent_digest='saved' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('third',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_file_access(n,l,v);
  assert not public.wa_file_access(n,l,gen_random_uuid());
  assert public.wa_file_context(n,l,'saved')->>'document'=v::text;
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  update public.user_consents set ai_data_sharing='granted' where user_id=a;
  assert not public.wa_file_access(n,l,v);
  assert public.wa_file_context(n,l,'saved') is null;
end $$;
rollback;
