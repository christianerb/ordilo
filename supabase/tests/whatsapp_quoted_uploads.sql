-- The two quoted IDs remain resolvable without retaining chat messages.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  second_actor uuid:=gen_random_uuid(); second_family uuid:=gen_random_uuid(); private_file uuid:=gen_random_uuid();
  p text:=f||'/'||v||'/'||gen_random_uuid()||'/WhatsApp.pdf';
  body text:='Die Überweisung für die Schulfahrt ist bis 12. Mai fällig.';
  vec vector(1536):=(array[1]||array_fill(0,array[1535]))::vector;
begin
  insert into auth.users(id) values(a),(second_actor);
  insert into public.families(id,created_by,name) values(f,a,'Test'),(second_family,second_actor,'Other');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('upload',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert not has_function_privilege('authenticated','public.wa_document_matches(bigint,uuid,boolean,text,vector,uuid[])','execute');
  assert not has_function_privilege('anon','public.wa_open_upload(bigint,uuid,uuid)','execute');
  assert public.wa_file_edit(n,l,'direct_stage','upload',null,null,v,p,'application/pdf');
  assert public.wa_file_edit(n,l,'direct_save','upload',null,null,v,p,'application/pdf');
  update public.wa_jobs set phase='sent',sent_digest='receipt' where id=n;
  delete from public.wa_jobs where id=n;
  update public.documents set created_at=now()-interval '3 years',status='confirmed',ocr_text=body,document_type='other' where id=v;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('reply',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert not has_function_privilege('authenticated','public.wa_quoted_upload(bigint,uuid,text,text)','execute');
  assert public.wa_quoted_upload(n,l,'wrong','unknown') is null;
  assert public.wa_quoted_upload(n,gen_random_uuid(),'upload','receipt') is null;
  assert public.wa_quoted_upload(n,l,'wrong','receipt')=v;
  assert public.wa_quoted_upload(n,l,'upload','wrong')=v;
  assert public.wa_file_access(n,l,v);
  update public.documents set document_type='credentials' where id=v;
  assert public.wa_quoted_upload(n,l,'upload','receipt') is null;
  assert not public.wa_file_access(n,l,v);
  update public.documents set document_type='other' where id=v;
  update public.wa_jobs set phase='outbox' where id=n;
  assert public.wa_file_access(n,l,v);
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert not public.wa_file_access(n,l,v);
  assert not exists(select from public.wa_document_links where document_id=v);
end $$;
rollback;
