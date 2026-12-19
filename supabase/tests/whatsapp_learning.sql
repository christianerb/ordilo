-- Isolated SQL test. Production never receives these synthetic events.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); work jsonb; other jsonb; earlier bigint;
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert not has_table_privilege('authenticated','public.wa_learning','select');
  assert not has_function_privilege('anon','public.wa_claim_learning()','execute');
  assert not has_function_privilege('authenticated','public.wa_complete_learning(bigint,uuid,text,text)','execute');
  insert into public.wa_memory(binding,revision,sealed) values(b,v,'sealed');
  -- A failed delivery never blocks the next event. A late confirmation
  -- must not let two workers overwrite each other's entire memory document.
  for i in 1..3 loop
    insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,reserved)
      values('race'||i,h,b,now(),now()+interval '60 seconds',l,g,true) returning id into n;
    assert public.wa_stage_learning(n,l,v,'test',i=2);
    if i=2 then earlier:=n; end if;
    update public.wa_jobs set phase=case when i=1 then 'dead' else 'sent' end,
      sent_digest=repeat('a',64),lease=null where id=n;
  end loop;
  work:=public.wa_claim_learning();
  assert (work->>'id')::bigint=n;
  update public.wa_learning set awaiting=false where job_id=earlier;
  other:=public.wa_claim_learning();
  assert (other->>'id')::bigint=earlier;
  assert public.wa_check_learning(n,(work->>'claim')::uuid,v);
  assert public.wa_complete_learning(earlier,(other->>'claim')::uuid,'replacement');
  assert not public.wa_check_learning(n,(work->>'claim')::uuid,v);
  assert not public.wa_complete_learning(n,(work->>'claim')::uuid,'obsolete');
  work:=public.wa_claim_learning();
  assert work->>'memory'='replacement';
  assert public.wa_complete_learning(n,(work->>'claim')::uuid,null);
  select revision into v from public.wa_memory where binding=b;
  for i in 1..4 loop
    insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,reserved)
      values('learn'||i,h,b,now(),now()+interval '60 seconds',l,g,true) returning id into n;
    assert not public.wa_stage_learning(n,l,gen_random_uuid(),'test',false);
    assert public.wa_stage_learning(n,l,v,'test',false);
    assert not public.wa_stage_learning(n,l,v,'test',false);
    assert public.wa_claim_learning() is null;
    update public.wa_jobs set phase='sent',sent_digest=repeat('a',64),lease=null where id=n;
    work:=public.wa_claim_learning();
    assert (work->>'id')::bigint=n;
    assert public.wa_claim_learning() is null;
    assert not public.wa_complete_learning(n,gen_random_uuid(),'other');
    if i=1 then
      assert public.wa_complete_learning(n,(work->>'claim')::uuid,'new');
      assert not public.wa_complete_learning(n,(work->>'claim')::uuid,'replay');
      select revision into v from public.wa_memory where binding=b;
    elsif i=2 then
      update public.wa_memory set revision=gen_random_uuid(),sealed='forgotten' where binding=b returning revision into v;
      assert not public.wa_check_learning(n,(work->>'claim')::uuid,(work->>'revision')::uuid);
      assert not public.wa_complete_learning(n,(work->>'claim')::uuid,'stale');
      assert (select sealed is null from public.wa_learning where job_id=n);
    elsif i=3 then
      update public.wa_learning set due=now(),attempts=3 where job_id=n;
      assert public.wa_claim_learning() is null;
      assert (select sealed is null from public.wa_learning where job_id=n);
    else
      update public.user_consents set ai_data_sharing='declined' where user_id=a;
      assert not public.wa_complete_learning(n,(work->>'claim')::uuid,'revoked');
      assert not exists(select from public.wa_learning where binding=b);
    end if;
  end loop;
end $$;
rollback;
