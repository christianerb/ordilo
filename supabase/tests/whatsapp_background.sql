-- Run only against an isolated, migrated test database.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); pending jsonb; next_job bigint;
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('first',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_memory_read(n,l) is null;
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert not has_function_privilege('authenticated','public.wa_research(bigint,uuid,text,text,text,text)','execute');
  assert public.wa_research(n,l,'start',repeat('c',64),'body','ack')='unavailable';
  update public.wa_jobs set reserved=true where id=n;
  assert public.wa_research(n,l,'start',repeat('c',64),'body','ack')='started';
  pending:=public.wa_claim_job();
  assert (pending->>'id')::bigint=n;
  assert public.wa_claim_job() is null;
  assert public.wa_finish(n,(pending->>'lease')::uuid,'sent','digest');
  pending:=public.wa_claim_job();
  assert (pending->>'research_parent')::bigint=n;
  assert not public.wa_checkpoint_research((pending->>'id')::bigint,(pending->>'lease')::uuid,2,'skip');
  assert public.wa_checkpoint_research((pending->>'id')::bigint,(pending->>'lease')::uuid,1,'sealed');
  assert not public.wa_checkpoint_research((pending->>'id')::bigint,(pending->>'lease')::uuid,1,'repeat');
  pending:=public.wa_claim_job();
  assert pending->>'payload'='sealed' and pending->>'attempts'='1';
  insert into public.wa_jobs(event_key,subject,binding,received_at,grants)
    values('control',h,b,now(),g) returning id into next_job;
  select (public.wa_claim_job()->>'lease')::uuid into l;
  assert public.wa_research(next_job,l,'status')='step-1';
  assert public.wa_finish((pending->>'id')::bigint,(pending->>'lease')::uuid,'retry',null);
  assert public.wa_research(next_job,l,'status')='retrying';
  update public.wa_jobs set available_at=now() where id=(pending->>'id')::bigint;
  pending:=public.wa_claim_job();
  assert pending->>'attempts'='2' and pending->>'payload'='sealed';
  assert public.wa_research(next_job,l,'cancel')='cancelled';
  assert not public.wa_finish((pending->>'id')::bigint,(pending->>'lease')::uuid,'outbox','late answer');
  assert public.wa_research(next_job,l,'status')='idle';
end $$;
rollback;
