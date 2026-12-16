-- Run only against an isolated, migrated test database.
\set ON_ERROR_STOP on
begin;
do $$
declare
  failed_path text; saved_path text;
  other_family uuid:=gen_random_uuid();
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
  failed_path:=f||'/'||v||'/'||gen_random_uuid()||'/WhatsApp.pdf';
  saved_path:=f||'/'||v||'/'||gen_random_uuid()||'/WhatsApp.pdf';
  assert public.wa_file_edit(n,l,'stage','first','offer',null,v,failed_path,'application/pdf');
  begin
    assert public.wa_file_edit(n,l,'save','first','offer',null,v,failed_path,'application/pdf');
    raise exception 'rollback fixture' using errcode='Z0001';
  exception when sqlstate 'Z0001' then null;
  end;
  assert public.wa_file_edit(n,l,'stage','first','offer',null,v,saved_path,'application/pdf');
  assert public.wa_file_edit(n,l,'save_metered','first','offer',null,v,saved_path,'application/pdf');
  update public.wa_upload_attempts set cleanup_after=now() where owner_job=n;
  assert public.wa_expired_uploads()=array[failed_path];
  assert public.wa_expired_uploads()='{}'::text[];
  update public.wa_upload_attempts set cleanup_after=now() where owner_job=n;
  assert public.wa_expired_uploads()=array[failed_path];
  perform public.wa_removed_uploads(array[failed_path]);
  assert not exists(select from public.wa_upload_attempts where owner_job=n);
  assert (select file_url=saved_path from public.documents where id=v);
  assert public.wa_file_context(n,l,'offer')->>'source'='second';
  assert not public.wa_file_edit(n,l,'save','first','offer',null,v,'invalid','application/pdf');
  assert (select count(*)=1 from public.processing_jobs where document_id=v and job_type='ocr');
  update public.wa_jobs set phase='sent',sent_digest='saved' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('third',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_file_access(n,l,v);
  assert not public.wa_file_access(n,l,gen_random_uuid());
  assert public.wa_file_context(n,l,'saved')->>'document'=v::text;
  insert into auth.users(id) values(other_family);
  insert into public.families(id,created_by,name) values(other_family,other_family,'Other');
  insert into public.family_memberships(family_id,user_id,role) values(other_family,a,'viewer');
  update public.family_memberships set role='adult' where family_id=other_family and user_id=a;
  assert found and public.wa_file_access(n,l,v);
  assert public.wa_file_edit(n,l,'reference','second','saved',null,v,null,null);
  assert not has_function_privilege('authenticated','public.wa_release_files()','execute');
  assert not public.wa_wait_for_file(n,gen_random_uuid(),v,repeat('c',64),'body','ack');
  assert not public.wa_wait_for_file(n,l,gen_random_uuid(),repeat('c',64),'body','ack');
  assert public.wa_wait_for_file(n,l,v,repeat('c',64),'body','ack');
  assert not public.wa_wait_for_file(n,l,v,repeat('c',64),'body','ack');
  assert (select phase='outbox' and payload='ack' from public.wa_jobs where id=n);
  update public.wa_jobs set lease=l,available_at=now()+interval '60 seconds' where id=n;
  assert public.wa_file_status_allowed(n,l,v);
  assert not public.wa_file_status_allowed(n,l,gen_random_uuid());
  assert not public.wa_file_access(n,l,v);
  perform public.wa_release_files();
  assert not exists(select from public.wa_jobs where event_key=repeat('c',64));
  update public.wa_jobs set phase='sent',sent_digest='ack' where id=n;
  perform public.wa_release_files();
  assert not exists(select from public.wa_jobs where event_key=repeat('c',64));
  update public.documents set status='analyzed' where id=v;
  perform public.wa_release_files();
  perform public.wa_release_files();
  assert (select waiting_body is null from public.wa_jobs where id=n);
  select id into strict n from public.wa_jobs where event_key=repeat('c',64) and phase='inbox' and payload='body';
  update public.wa_jobs set lease=l,available_at=now()+interval '60 seconds' where id=n;
  assert public.wa_file_access(n,l,v);
  update public.documents set status='uploaded' where id=v;
  update public.wa_jobs set phase='outbox' where id=n;
  assert not public.wa_file_access(n,l,v);
  update public.documents set status='analyzed' where id=v;
  assert public.wa_file_access(n,l,v);
  update public.documents set document_type='credentials' where id=v;
  assert not public.wa_file_access(n,l,v);
  update public.documents set document_type=null,corrections_text='updated' where id=v;
  assert not public.wa_file_access(n,l,v);
  update public.wa_jobs set phase='inbox' where id=n;
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  update public.user_consents set ai_data_sharing='granted' where user_id=a;
  assert not public.wa_file_access(n,l,v);
  assert public.wa_file_context(n,l,'saved') is null;
  update public.wa_jobs set phase='outbox' where id=n;
  assert not public.wa_file_status_allowed(n,l,v);
end $$;
rollback;
