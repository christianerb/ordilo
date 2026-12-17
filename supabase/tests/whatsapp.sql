-- Disposable migrated local database only.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); k uuid; j jsonb;
  h text:=repeat('1',64); code text:=repeat('2',64);
begin
  assert not has_function_privilege('authenticated','public.wa_claim_job()','execute');
  assert not has_table_privilege('authenticated','public.wa_jobs','select');
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.family_memberships(family_id,user_id,role) values(f,a,'owner') on conflict do nothing;
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.wa_request_link(f,code);
  assert public.wa_enqueue('1',h,clock_timestamp(),'sealed','pair',code,'Test');
  assert not public.wa_enqueue('1',h,clock_timestamp(),'sealed','pair',code,'Test');
  assert not exists(select 1 from public.wa_links where code_hash=code);
  j:=public.wa_claim_job();
  k:=(j->>'binding')::uuid;
  assert k is not null;
  assert public.wa_authority((j->>'id')::bigint,(j->>'lease')::uuid) is null;
  assert public.wa_finish((j->>'id')::bigint,(j->>'lease')::uuid,'outbox','sealed');
  j:=public.wa_claim_job();
  assert j->>'phase'='outbox';
  assert public.wa_finish((j->>'id')::bigint,(j->>'lease')::uuid,'sent','1');
  perform public.manage_channels(f,'allow',k,array['tasks.read','tasks.propose']);
  -- A failed job backs off, loses its previous lease and cannot block the next message forever.
  assert public.wa_enqueue('retry',h,clock_timestamp(),'sealed','text',null,'Test');
  for attempt in 1..4 loop
    j:=public.wa_claim_job();
    assert (j->>'attempts')::int=attempt;
    assert public.wa_finish((j->>'id')::bigint,(j->>'lease')::uuid,'retry');
    assert not public.wa_finish((j->>'id')::bigint,(j->>'lease')::uuid,'outbox','stale');
    assert public.wa_claim_job() is null;
    update public.wa_jobs set available_at=now() where id=(j->>'id')::bigint;
  end loop;
  assert public.wa_claim_job() is null;
  assert (select phase='dead' and payload is null from public.wa_jobs where id=(j->>'id')::bigint);
  assert public.wa_enqueue('2',h,clock_timestamp(),'sealed','text',null,'Test');
  assert public.wa_enqueue('3',h,clock_timestamp(),'sealed','text',null,'Test');
  j:=public.wa_claim_job();
  assert public.wa_claim_job() is null;
  assert public.wa_authority((j->>'id')::bigint,(j->>'lease')::uuid)->>'actor'=a::text;
  assert public.wa_enqueue('4',h,clock_timestamp(),'sealed','stop',null,'Test');
  assert public.wa_authority((j->>'id')::bigint,(j->>'lease')::uuid) is null;
  assert not public.wa_finish((j->>'id')::bigint,(j->>'lease')::uuid,'outbox','late');
  assert (select revoked_at is not null from public.channel_connections where id=k);
  assert not public.wa_enqueue('5',h,now()-interval '25 hours','sealed','text',null,'Test');
end;
$$;
rollback;
