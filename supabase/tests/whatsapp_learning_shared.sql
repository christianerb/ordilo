-- Isolated SQL test. Production never receives these synthetic events.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  outsider uuid:=gen_random_uuid(); partner uuid:=gen_random_uuid(); second_binding uuid:=gen_random_uuid(); other_family uuid:=gen_random_uuid(); unrelated uuid:=gen_random_uuid();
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
  insert into public.family_memory(family_id, revision, sealed) values(f, l, repeat('a',524288));
  begin
    update public.family_memory set sealed=repeat('a',524289) where family_id=f;
    raise exception 'Unbounded family memory';
  exception when check_violation then null;
  end;
  update public.family_memory set sealed='original' where family_id=f;
  for i in 1..2 loop
    insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,reserved)
      values('shared'||i,h,b,now(),now()+interval '60 seconds',l,g,true) returning id into n;
    assert public.wa_stage_learning(n,l,v,'test',false,null,null,l,null);
    if i=1 then earlier:=n; end if;
    update public.wa_jobs set phase='sent',sent_digest=repeat('a',64),lease=null where id=n;
  end loop;
  work:=public.wa_claim_learning();
  assert work is not null and (work->>'id')::bigint=earlier;
  assert public.wa_claim_learning() is null;
  assert not public.wa_complete_learning(earlier,gen_random_uuid(),null,null);
  assert public.wa_complete_learning(earlier,(work->>'claim')::uuid,null,null), 'shared no-op did not close';
  assert not public.wa_complete_learning(earlier,(work->>'claim')::uuid,null,null);
  other:=public.wa_claim_learning();
  assert other is not null and (other->>'id')::bigint=n;
  assert other->>'family_memory'='original' and (other->>'family_revision')::uuid=l;
  -- A follow-up can arrive while a different worker is still saving the correction.
  insert into public.wa_jobs(event_key,subject,binding,received_at,grants)
    values('follow-up',h,b,now(),g);
  -- A second parent waits too, while a different family can still make progress.
  insert into auth.users(id) values(partner),(outsider);
  insert into public.family_memberships(family_id,user_id,role) values(f,partner,'adult');
  insert into public.families(id,created_by,name) values(other_family,outsider,'Other');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(second_binding,f,partner,'whatsapp','Partner',repeat('d',64),g,g,now()),
          (unrelated,other_family,outsider,'whatsapp','Other',repeat('c',64),g,g,now());
  insert into public.wa_jobs(event_key,subject,binding,received_at,grants)
    values('partner',repeat('d',64),second_binding,now(),g);
  insert into public.wa_jobs(event_key,subject,binding,received_at) values('independent',repeat('c',64),unrelated,now());
  assert (public.wa_claim_job()->>'event_key') is not distinct from 'independent';
  insert into public.wa_proactive_schedules(binding,morning_enabled) values(b,true);
  assert not exists(select from public.wa_proactive_eligible() where binding=b);
  assert public.wa_claim_job() is null, 'follow-up can read the stale ferry';
  update public.wa_jobs set lease=l where event_key='follow-up';
  update public.wa_jobs set available_at=now()+interval '60 seconds' where event_key='follow-up';
  assert (public.wa_memory_read((select id from public.wa_jobs where event_key='follow-up'), l)->>'learning_pending')::boolean;
  assert not public.wa_complete_learning(n,(other->>'claim')::uuid,'personal','corrected');
  update public.wa_jobs set available_at=now(),lease=null,phase='outbox' where event_key='follow-up';
  assert not public.wa_complete_learning(n,(other->>'claim')::uuid,'personal','corrected');
  update public.wa_jobs set phase='inbox' where event_key='follow-up';
  assert public.wa_complete_learning(n,(other->>'claim')::uuid,'personal','corrected'), 'queued question blocks correction';
  assert exists(select from public.wa_proactive_eligible() where binding=b);
  work:=public.wa_claim_job();
  assert work->>'event_key' = 'follow-up';
  assert not (public.wa_memory_read((work->>'id')::bigint,(work->>'lease')::uuid)->>'learning_pending')::boolean;
  assert public.wa_claim_job()->>'event_key' = 'partner';
  assert (select sealed='corrected' from public.family_memory where family_id=f);
  assert public.wa_claim_learning() is null;
  assert not has_function_privilege('authenticated','public.wa_defer_learning(bigint,uuid)','execute');
  assert not public.wa_defer_learning(n,(other->>'claim')::uuid);
end $$;
rollback;
