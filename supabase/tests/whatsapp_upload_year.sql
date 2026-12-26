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
  update public.documents set created_at='2023-12-31T23:10:00Z',ocr_text='Bescheid aus 2018 mit Referenz 20212.' where id=v;
  assert public.wa_upload_year(n,l,2024,true)=array[v];
  assert public.wa_upload_year(n,l,2023,true)='{}';
  assert public.wa_upload_year(n,l,2018,true)='{}';
  assert public.wa_upload_year(n,l,2018,false)=array[v];
  assert public.wa_upload_year(n,l,2021,false)='{}';
  assert public.wa_upload_year(n,gen_random_uuid(),2024,true)='{}';
  assert not has_function_privilege('authenticated','public.wa_upload_year(bigint,uuid,integer,boolean)','execute');
  assert not has_function_privilege('authenticated','public.wa_archive_year(bigint,uuid,integer,boolean,uuid[])','execute');
  insert into public.documents(id,family_id,uploaded_by,status,ocr_text,title,document_type,file_url,created_at)
    values(other,f,a,'confirmed',body,'Brief 2018','letter','browser.pdf','2020-05-01'),
      (private_file,second_family,second_actor,'confirmed',body,'Brief 2018','letter','private.pdf','2020-05-01');
  assert public.wa_archive_year(n,l,2018,false,null)=array[v,other];
  assert public.wa_archive_year(n,l,2018,false,array[other,private_file])=array[other];
  assert public.wa_archive_year(n,l,2020,true,null)=array[other];
  assert public.wa_archive_year(n,l,2018,true,null)='{}';
  assert public.wa_archive_year(n,l,2018,false,'{}')='{}';
  assert public.wa_archive_year(n,gen_random_uuid(),2020,true,null)='{}';
  assert not has_function_privilege('authenticated','public.wa_corrected_body(uuid)','execute');
  update public.documents set title='Brief',summary='Elternabend im Jahr 2016',corrections_text='Familienkorrektur' where id=other;
  assert public.wa_archive_year(n,l,2016,false,array[other])=array[other];
  assert public.wa_archive_year(n,l,2018,false,array[other])='{}';
  update public.documents set document_type='credentials' where id=other;
  assert public.wa_archive_year(n,l,2018,false,null)=array[v];
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert public.wa_archive_year(n,l,2018,false,null)='{}';
  assert public.wa_upload_year(n,l,2024,false)='{}';
end $$;
rollback;
