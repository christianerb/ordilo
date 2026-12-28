-- Run only against an isolated, migrated test database.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); v uuid;
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  assert not has_table_privilege('authenticated','public.wa_memory','select');
  assert not has_function_privilege('anon','public.wa_memory_read(bigint,uuid)','execute');
  assert not has_function_privilege('authenticated','public.wa_memory_save(bigint,uuid,uuid,text,text,uuid,text,boolean)','execute');
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('first',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_memory_read(n,l) is null;
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert public.wa_memory_read(n,gen_random_uuid()) is null;
  assert public.wa_memory_save(n,l,null,'ciphertext','reply');
  assert not public.wa_memory_save(n,l,null,'replay','reply');
  assert (select phase='outbox' and payload='reply' from public.wa_jobs where id=n);
  update public.wa_jobs set lease=l,available_at=now()+interval '60 seconds' where id=n;
  assert public.wa_memory_read(n,l)->>'sealed'='ciphertext';
  v:=(public.wa_memory_read(n,l)->>'revision')::uuid;
  assert not public.wa_memory_save(n,l,v,null,'reply');
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('next',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert not public.wa_memory_save(n,l,null,'stale','reply');
  update public.family_memberships set role=role where user_id=a and family_id=f;
  assert found and (public.wa_memory_read(n,l)->>'revision')::uuid=v;
  begin
    update public.family_memberships set role='adult' where user_id=a and family_id=f;
    assert not exists(select from public.wa_memory where binding=b);
    raise exception 'rollback fixture' using errcode='Z0001';
  exception when sqlstate 'Z0001' then null;
  end;
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert public.wa_memory_read(n,l) is null;
  update public.user_consents set ai_data_sharing='granted' where user_id=a;
  assert public.wa_memory_read(n,l)->>'sealed' is null;
  assert public.wa_memory_save(n,l,null,'again','reply');
  update public.channel_connections set revoked_at=now() where id=b;
  assert not exists(select from public.wa_memory where binding=b);
end $$;
rollback;
