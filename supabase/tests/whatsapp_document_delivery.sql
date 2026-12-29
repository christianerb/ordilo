-- Only disposable synthetic families. Exercise real service-side transactions.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); d uuid; p text;
  source text; fingerprint text:=repeat('e',64); first_job bigint;
begin
  assert not has_function_privilege('authenticated',
    'public.wa_commit_upload(bigint,uuid,text,text,uuid,text,text,boolean,text,text,text,text)','execute');
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  for i in 1..3 loop
    source:='attachment-'||i;
    d:=case when i=1 then v else gen_random_uuid() end;
    p:=f||'/'||d||'/'||gen_random_uuid()||'/WhatsApp.pdf';
    insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
      values(source,h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
    assert public.wa_file_edit(n,l,'direct_stage',source,null,null,d,p,'application/pdf');
    assert public.wa_commit_upload(n,gen_random_uuid(),source,null,d,p,'application/pdf',false,
      fingerprint,null,null,null) is null;
    assert public.wa_commit_upload(n,l,'wrong',null,d,p,'application/pdf',false,
      fingerprint,null,null,null) is null;
    assert public.wa_commit_upload(n,l,source,null,d,p,'application/pdf',false,
      fingerprint,'Brief '||i||'.pdf',repeat(i::text,64),'encrypted-'||i)=case when i=2 then v else d end;
    assert public.wa_file_access(n,l,case when i=2 then v else d end);
    update public.wa_jobs set phase='sent',sent_digest='receipt-'||i where id=n;
    if i=1 then
      first_job:=n;
      perform public.wa_release_files();
      assert (select waiting_body='encrypted-1' from public.wa_jobs where id=n);
    elsif i=2 then
      assert (select original_filename='Brief 1.pdf' from public.documents where id=v);
      assert not exists(select from public.documents where id=d);
      assert (select count(*)=1 from public.processing_jobs where document_id=v);
      assert exists(select from public.wa_upload_attempts where object_path=p and cleanup_after<=now());
      update public.documents set status='failed' where id=v;
      perform public.wa_release_files();
      perform public.wa_release_files();
      assert (select count(*)=1 from public.wa_jobs where file_origin=first_job and payload='encrypted-1');
      assert not exists(select from public.wa_jobs where payload='encrypted-2');
    else
      -- A failed upload must not prevent a new attempt.
      update public.documents set status='confirmed' where id=d;
      perform public.wa_release_files();
      assert (select waiting_body is null from public.wa_jobs where id=n);
      assert not exists(select from public.wa_jobs where payload='encrypted-3');
    end if;
  end loop;
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert not exists(select from public.wa_document_links where binding=b);
end $$;
rollback;
