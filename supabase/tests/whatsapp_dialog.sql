-- Disposable migrated local database only.
\set ON_ERROR_STOP on
begin;
do $$
declare
  t uuid; n bigint; l uuid; r jsonb; x text; a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); k uuid; j jsonb;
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
  assert not has_function_privilege('authenticated','public.wa_decide(bigint,uuid,text,text,text)','execute');
  perform set_config('request.jwt.claim.sub','',true);
  foreach x in array array['confirm','reject','expired'] loop
    assert public.wa_enqueue(x,h,clock_timestamp(),'sealed','text',null,'Test');
    j:=public.wa_claim_job(); n:=(j->>'id')::bigint; l:=(j->>'lease')::uuid;
    assert public.wa_reserve(n,l,3)='{}';
    assert public.wa_reserve(n,l,3) is null;
    r:=public.wa_prepare(n,l,'{"action":"tasks.create","values":{"title":"TÜV","due_date":"2027-01-01"}}');
    assert r->'values'->>'title'='TÜV';
    assert public.wa_prepare(n,l,'{}')=r;
    assert public.wa_finish(n,l,'outbox','sealed');
    j:=public.wa_claim_job();
    assert public.wa_finish(n,(j->>'lease')::uuid,'sent','msg-'||x);
    if x='expired' then
      update public.action_proposals set expires_at=now()-interval '1 minute'
        where id=(select proposal_id from public.wa_jobs where id=n);
    end if;
    assert public.wa_enqueue(x||'click',h,clock_timestamp(),'sealed','button',null,'Test');
    j:=public.wa_claim_job(); n:=(j->>'id')::bigint; l:=(j->>'lease')::uuid;
    assert public.wa_decide(n,l,x,'wrong','confirm') is null;
    assert public.wa_decide(n,l,'wrong','msg-'||x,'confirm') is null;
    if x='expired' then
      assert public.wa_decide(n,l,x,'msg-'||x,'confirm') is null;
      assert public.wa_reserve(n,l,3)->>'limited'='true';
    else
      r:=public.wa_decide(n,l,x,'msg-'||x,x);
      assert r->>'state'=(case when x='confirm' then 'completed' else 'rejected' end), r::text;
      assert public.wa_decide(n,l,x,'msg-'||x,x)=r;
      assert auth.uid() is null;
    end if;
    assert public.wa_finish(n,l,'dead');
  end loop;
  assert (select count(*)=1 from public.tasks where family_id=f and title='TÜV' and due_date='2027-01-01');
  select id into strict t from public.tasks where family_id=f;
  foreach x in array array['changed','relinked'] loop
    assert public.wa_enqueue(x,h,clock_timestamp(),'sealed','text',null,'Test');
    j:=public.wa_claim_job(); n:=(j->>'id')::bigint; l:=(j->>'lease')::uuid;
    assert public.wa_reserve(n,l,50)='{}';
    r:=public.wa_prepare(n,l,jsonb_build_object('action','tasks.complete','id',t));
    assert r->>'title'='TÜV';
    assert public.wa_finish(n,l,'outbox','sealed');
    j:=public.wa_claim_job();
    assert public.wa_finish(n,(j->>'lease')::uuid,'sent','msg-'||x);
    if x='changed' then
      update public.tasks set due_date='2027-01-04' where id=t;
    else
      perform set_config('request.jwt.claim.sub',a::text,true);
      perform public.manage_channels(f,'revoke',k);
      k:=public.stage_channel(a,f,'whatsapp',h,'Test',array['tasks.read','tasks.propose']);
      perform public.manage_channels(f,'allow',k,array['tasks.read','tasks.propose']);
      perform set_config('request.jwt.claim.sub','',true);
    end if;
    assert public.wa_enqueue(x||'click',h,clock_timestamp(),'sealed','button',null,'Test');
    j:=public.wa_claim_job(); n:=(j->>'id')::bigint; l:=(j->>'lease')::uuid;
    assert public.wa_authority(n,l) is not null;
    r:=public.wa_decide(n,l,x,'msg-'||x,'confirm');
    if x='changed' then
      assert r->>'error'='CONFLICT';
    else
      assert r is null;
    end if;
    assert public.wa_finish(n,l,'dead');
    assert (select status='open' and due_date='2027-01-04' from public.tasks where id=t);
  end loop;
end;
$$;
rollback;
