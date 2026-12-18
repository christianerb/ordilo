-- Run only against an isolated, migrated test database.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); proposal uuid; r jsonb;
begin
  assert not has_function_privilege('authenticated','public.wa_revise(bigint,uuid,text,jsonb,text)','execute');
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.tasks(id,family_id,title,confirmed,due_date) values(t,f,'Test',true,'2026-12-17');
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,reserved)
    values('first',h,b,now(),now()+interval '60 seconds',l,g,true) returning id into n;
  assert public.wa_prepare(n,l,jsonb_build_object('action','tasks.update','id',t,'values','{"due_date":"2026-12-18"}'::jsonb)) is not null;
  select proposal_id into proposal from public.wa_jobs where id=n;
  update public.wa_jobs set phase='sent',sent_digest='fri' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,reserved)
    values('completion',h,b,now(),now()+interval '60 seconds',l,g,true) returning id into n;
  assert public.wa_prepare(n,l,jsonb_build_object('action','tasks.complete','id',t)) is not null;
  update public.wa_jobs set phase='sent',sent_digest='done' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,reserved)
    values('second',h,b,now(),now()+interval '60 seconds',l,g,true) returning id into n;
  assert public.wa_revision_sources(n,l,'done')='{}'::text[];
  assert public.wa_revision_sources(n,l)=array['first'];
  assert public.wa_revise(n,l,'first','{"due_date":"2026-12-21"}','foreign') is null;
  assert public.wa_revise(n,l,'first','{"status":"done"}') is null;
  assert public.wa_revise(n,l,'first','{"due_date":"bad"}') is null;
  assert (select state='pending' from public.action_proposals where id=proposal);
  r:=public.wa_revise(n,l,'first','{"due_date":"2026-12-21"}');
  assert r->'values'->>'due_date'='2026-12-21';
  assert public.wa_prepare(n,l,'{}')=r;
  assert (select state='rejected' and payload is null from public.action_proposals where id=proposal);
  assert (select due_date='2026-12-17' from public.tasks where id=t);
  update public.wa_jobs set phase='sent',sent_digest='mon' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,reserved)
    values('third',h,b,now(),now()+interval '60 seconds',l,g,true) returning id into n;
  begin
    update public.tasks set title='Changed elsewhere' where id=t;
    assert public.wa_revise(n,l,'second','{"due_date":"2026-12-22"}') is null;
    raise exception 'rollback fixture' using errcode='Z0001';
  exception when sqlstate 'Z0001' then null;
  end;
  assert public.wa_decide(n,l,'first','fri','confirm')->>'error'='CONFLICT';
  assert public.wa_decide(n,l,'second','mon','confirm')->>'state'='completed';
  assert public.wa_decide(n,l,'second','mon','confirm')->>'state'='completed';
  assert (select due_date='2026-12-21' from public.tasks where id=t);
  assert (select count(*)=1 from public.action_executions where task_id=t);
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  update public.wa_jobs set agent_context='sealed' where event_key='second';
  assert public.wa_undo_update(n,l,'wrong','second','{"due_date":"2026-12-17"}') is null;
  begin
    update public.tasks set title='Changed elsewhere' where id=t;
    assert public.wa_undo_update(n,l,'mon','second','{"due_date":"2026-12-17"}') is null;
    raise exception 'rollback fixture' using errcode='Z0001';
  exception when sqlstate 'Z0001' then null;
  end;
  assert public.wa_undo_update(n,l,'mon','second','{"due_date":"2026-12-17"}') is not null;
  assert (select due_date='2026-12-21' from public.tasks where id=t);
end $$;
rollback;
