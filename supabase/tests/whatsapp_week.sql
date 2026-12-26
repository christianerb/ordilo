\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  second_actor uuid:=gen_random_uuid(); second_family uuid:=gen_random_uuid(); private_file uuid:=gen_random_uuid();
  rev uuid; prior uuid; response jsonb;
begin
  insert into auth.users(id) values(a),(second_actor);
  insert into public.families(id,created_by,name) values(f,a,'Test'),(second_family,second_actor,'Other');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('upload',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert not has_function_privilege('authenticated','public.family_week(uuid,uuid,text,uuid,text,bigint,uuid,uuid)','execute');
  assert not has_table_privilege('authenticated','public.week_state','select');
  assert not has_table_privilege('anon','public.week_versions','select');
  assert public.family_week(f,second_actor) is null;
  assert public.family_week(second_family,a) is null;
  assert public.family_week(f,a,'bad',null,'payload',n,gen_random_uuid()) is null;
  insert into public.family_memory(family_id,sealed) values(f,'encrypted prior list') returning revision into prior;
  assert public.family_week(f,a)->>'legacy'='encrypted prior list';
  assert public.family_week(f,a,'a',null,'payload')->>'conflict'='true';
  response:=public.family_week(f,a,'a',null,'payload',n,l,prior);
  rev:=(response->>'revision')::uuid;
  assert rev is not null;
  assert public.family_week(f,a,'a',null,'duplicate')->>'duplicate'='true';
  assert public.family_week(f,a,'b',null,'stale')->>'conflict'='true';
  assert public.family_week(f,a)->>'sealed'='payload';
  assert public.family_week(f,a)->>'legacy' is null;
  assert public.family_week(f,a,'b',rev,'updated')->>'revision'<>rev::text;
  assert (select count(*)=2 from public.week_operations where family_id=f);
  assert (select count(*)=1 from public.week_versions where family_id=f);
  assert not has_function_privilege('authenticated','public.week_pass_state(text,uuid,text,uuid,uuid)','execute');
  assert public.manage_week_pass(f,second_actor,'issue',h,current_date+1) is null;
  assert public.manage_week_pass(f,a,'issue',h,current_date+1,n,l)->>'active'='true';
  assert public.week_pass_state(repeat('c',64)) is null;
  assert public.week_pass_state(h)->>'sealed'='updated';
  assert public.week_pass_state(h,gen_random_uuid(),'stale',rev)->>'conflict'='true';
  assert public.manage_week_pass(f,a,'revoke',null,null,n,l)->>'active'='false';
  assert public.week_pass_state(h) is null;
  perform public.manage_week_pass(f,a,'issue',h,current_date+1,n,l);
  update public.week_passes set expires_at=now()-interval '1 second' where fingerprint=h;
  assert public.week_pass_state(h) is null;
  perform public.manage_week_pass(f,a,'issue',repeat('c',64),current_date+1,n,l);
  assert public.week_pass_state(h) is null;
  assert public.week_pass_state(repeat('c',64))->>'sealed'='updated';
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert public.week_pass_state(repeat('c',64)) is null;
  assert public.family_week(f,a,'c',null,null,n,l) is null;
  assert public.family_week(f,a)->>'sealed'='updated';
  perform set_config('request.jwt.claim.sub',second_actor::text,true);
  set local role authenticated;
  assert not exists(select from public.week_versions);
  reset role;
  perform set_config('request.jwt.claim.sub',a::text,true);
  set local role authenticated;
  assert exists(select from public.week_versions where family_id=f);
  reset role;
  insert into public.family_memberships(family_id,user_id,role) values(f,second_actor,'viewer');
  assert public.family_week(f,second_actor) is null;
  update public.family_memberships set role='adult' where family_id=f and user_id=second_actor;
  assert public.family_week(f,second_actor)->>'sealed'='updated';
  delete from public.family_memberships where family_id=f and user_id=second_actor;
  assert public.family_week(f,second_actor) is null;
end $$;
rollback;
