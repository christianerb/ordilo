-- A receipt and its job may disappear. The document remains searchable.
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
  first_page uuid[];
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
  delete from public.wa_jobs where id=n;
  update public.documents set created_at=now()-interval '17 months',ocr_text=body,status='confirmed',document_type='other' where id=v;
  insert into public.documents(id,family_id,uploaded_by,status,ocr_text,title,document_type,file_url)
    values(other,f,a,'confirmed',body,'Browser','other','browser.pdf'),(private_file,second_family,second_actor,'confirmed',body,'Foreign','other','other.pdf');
  insert into public.document_embeddings(document_id,family_id,chunk_text,embedding)
    values(v,f,body,vec),(v,f,'Obsolete OCR',vec),(other,f,body,vec),(private_file,second_family,body,vec);
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('ask',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert exists(select from public.semantic_search(vec,f,10) where document_id=v and score>0.95);
  assert not exists(select from public.semantic_search(vec,second_family,10) where document_id=v);
  assert not has_function_privilege('authenticated','public.wa_upload_matches(bigint,uuid,text,vector,uuid[],uuid[])','execute');
  update public.documents set title='Schullandheim' where id=v;
  assert exists(select from public.wa_upload_matches(n,l,'Schullandheim',null,null,'{}')
    where document_id=v and excerpt is null and source_title='Schullandheim' and uploaded_at<now()-interval '1 year');
  assert exists(select from public.wa_upload_matches(n,l,'',vec,null,'{}')
    where document_id=v and excerpt=body and source_title='Schullandheim');
  assert not exists(select from public.wa_upload_matches(n,l,'Schulfahrt',null,null,array[v]));
  assert not exists(select from public.wa_upload_matches(n,l,'',vec,null,array[v]));
  assert not exists(select from public.wa_upload_matches(n,l,'Schullandheim',null,'{}','{}'));
  assert not exists(select from public.wa_upload_matches(n,l,'Foreign',null,array[private_file],'{}'));
  assert not exists(select from public.wa_upload_matches(n,gen_random_uuid(),'Schullandheim',null,null,'{}'));
  assert (select count(*)=1 from public.wa_document_matches(n,l,true,'Schulfahrt',null,null));
  assert (select count(*)=0 from public.wa_document_matches(n,l,true,'Klassenfahrt',null,null));
  assert (select document_id=v and excerpt=body from public.wa_document_matches(n,l,true,'',vec,null));
  assert (select count(*)=2 from public.wa_document_matches(n,l,false,'',vec,null));
  assert (select document_id=other from public.wa_document_matches(n,l,false,'',vec,array[other]));
  assert (select count(*)=0 from public.wa_document_matches(n,l,false,'',vec,'{}'));
  assert (select count(*)=0 from public.wa_document_matches(n,gen_random_uuid(),true,'',vec,null));
  update public.documents set ocr_text=body||E'\n![Schullogo](bild.png)\n\nBitte beachten.' where id=v;
  update public.document_embeddings set chunk_text=body||E'\n\nBitte beachten.' where document_id=v and chunk_text=body;
  assert exists(select from public.wa_document_matches(n,l,true,'',vec,null) where document_id=v and excerpt=body||E'\n\nBitte beachten.');
  update public.documents set ocr_text='Überholt' where id=v;
  assert not exists(select from public.wa_document_matches(n,l,true,'',vec,null));
  update public.documents set ocr_text=body where id=v;
  assert not public.wa_open_upload(n,l,private_file);
  assert not public.wa_open_upload(n,l,other);
  assert public.wa_open_upload(n,l,v);
  update public.wa_jobs set phase='outbox' where id=n;
  assert public.wa_file_access(n,l,v);
  update public.documents set document_type='credentials' where id=v;
  assert not public.wa_file_access(n,l,v);
  update public.documents set document_type='other' where id=v;
  update public.wa_jobs set phase='sent',sent_digest='search-hit' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('follow',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_file_context(n,l,'search-hit')->>'document'=v::text;
  assert public.wa_file_edit(n,l,'reference','ask','search-hit',null,v,null,null);
  assert public.wa_file_access(n,l,v);
  -- More than one result page, including a source older than all new ones.
  with extra as (
    insert into public.documents(family_id,uploaded_by,status,ocr_text,document_type,file_url)
      select f,a,'confirmed',body,'other',gen_random_uuid()::text from generate_series(1,12)
      returning id
  )
  insert into public.wa_document_links(document_id,binding) select id,b from extra;
  select array_agg(document_id) into first_page from public.wa_upload_matches(n,l,'Schulfahrt',null,null,'{}');
  assert cardinality(first_page)=10 and not (v=any(first_page));
  assert (select count(*)=3 and bool_or(document_id=v) and not bool_or(document_id=any(first_page))
      from public.wa_upload_matches(n,l,'Schulfahrt',null,null,first_page));
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert (select count(*)=0 from public.wa_document_matches(n,l,false,'',vec,null));
  assert not public.wa_file_access(n,l,v);
  assert not exists(select from public.wa_upload_matches(n,l,'Schullandheim',null,null,'{}'));
  assert not public.wa_open_upload(n,l,v);
end $$;
rollback;
