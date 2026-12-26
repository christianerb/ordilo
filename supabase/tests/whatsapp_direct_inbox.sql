-- Disposable local fixtures only. No provider calls.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  p text:=f||'/'||v||'/'||gen_random_uuid()||'/WhatsApp.pdf';
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('upload',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert not has_table_privilege('authenticated','public.wa_document_links','select');
  assert not public.wa_file_edit(n,l,'direct_stage','upload',null,null,v,p,'application/pdf');
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert not public.wa_file_edit(n,l,'direct_stage','different',null,null,v,p,'application/pdf');
  assert not public.wa_file_edit(n,l,'direct_stage','upload',null,null,v,p,'image/jpeg');
  assert not public.wa_file_edit(n,l,'direct_stage','upload',null,null,other,p,'application/pdf');
  assert public.wa_file_edit(n,l,'direct_stage','upload',null,null,v,p,'application/pdf');
  assert not public.wa_file_edit(n,gen_random_uuid(),'direct_save','upload',null,null,v,p,'application/pdf');
  assert public.wa_file_edit(n,l,'direct_save_metered','upload',null,null,v,p,'application/pdf');
  assert not public.wa_file_edit(n,l,'direct_save_metered','upload',null,null,v,p,'application/pdf');
  assert (select count(*)=1 from public.processing_jobs where document_id=v and job_type='ocr');
  assert public.wa_file_context(n,l)->>'document'=v::text;
  assert exists(select from public.wa_document_links where document_id=v and binding=b);
  -- A caption can queue its question on the upload job itself.
  assert public.wa_wait_for_file(n,l,v,repeat('c',64),'question','receipt');
  update public.wa_jobs set lease=l,available_at=now()+interval '60 seconds' where id=n;
  assert public.wa_file_access(n,l,v);
  assert public.wa_finish(n,l,'sent','sent-receipt');
  perform public.wa_release_files();
  assert not exists(select from public.wa_jobs where event_key=repeat('c',64));
  insert into public.tasks(family_id,document_id,title) values(f,v,'Ungeprüft');
  insert into public.documents(id,family_id,uploaded_by,status,file_url,original_filename,mime_type,upload_key)
    values(other,f,a,'analyzing','other','WhatsApp.pdf','application/pdf','wa_untrusted');
  update public.documents set status='analyzing' where id=v;
  update public.documents set status='analyzed',document_type='credentials' where id=v;
  assert (select status='analyzed' from public.documents where id=v);
  update public.documents set status='analyzing' where id=v;
  update public.documents set status='analyzed',document_type='other' where id in (v,other);
  assert (select status='analyzed' from public.documents where id=other);
  assert (select status='confirmed' and confirmed_at is not null from public.documents where id=v);
  assert (select not confirmed from public.tasks where document_id=v);
  assert (select count(*)=1 from public.processing_jobs where document_id=v and job_type='reindex');
  perform public.wa_release_files();
  perform public.wa_release_files();
  assert (select count(*)=1 from public.wa_jobs where file_origin=n and payload='question');
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert not exists(select from public.wa_document_links where binding=b);
  assert exists(select from public.documents where id=v);
end $$;
rollback;
