-- Run after all migrations in a disposable local Supabase database.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  f uuid := gen_random_uuid();
  other_family uuid := gen_random_uuid();
  person uuid := gen_random_uuid();
  task uuid;
  proposal uuid;
  replacement uuid;
  r jsonb;
begin
  insert into auth.users(id) values(a),(b);
  insert into public.families(id,name,created_by) values(f,'Test A',a),(other_family,'Test B',b);
  insert into public.family_memberships(family_id,user_id,role)
    values(f,a,'owner'),(f,b,'adult'),(other_family,b,'owner') on conflict do nothing;
  insert into public.family_members(id,family_id,name) values(person,other_family,'Test');
  assert not has_table_privilege('authenticated','public.action_proposals','SELECT');
  assert not has_function_privilege('anon','public.task_proposal(text,uuid,uuid,text,uuid,jsonb)','EXECUTE');
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.task_proposal('create',null,other_family,'tasks.create',null,'{"title":"Test"}')->>'error' = 'NOT_FOUND';
  assert public.task_proposal('create',null,f,'tasks.create',null,jsonb_build_object('title','Test','assigned_to',person))->>'error' = 'INVALID_INPUT';
  r := public.task_proposal('create',null,f,'tasks.create',null,'{"title":"TÜV"}');
  proposal := split_part(r->>'proposalId',':',2)::uuid;
  assert r->>'state' = 'pending';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.task_proposal('confirm',proposal)->>'error' = 'NOT_FOUND';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.task_proposal('confirm',proposal,patch => '{"title":"Andere"}')->>'error' = 'INVALID_INPUT';
  r := public.task_proposal('revise',proposal,null,'tasks.create',null,
    '{"title":"TÜV","due_date":"2031-01-01","recurrence":"yearly"}');
  replacement := split_part(r->>'proposalId',':',2)::uuid;
  assert public.task_proposal('confirm',proposal)->>'error' = 'CONFLICT';
  assert not exists(select 1 from public.tasks where family_id = f);
  r := public.task_proposal('confirm',replacement);
  assert r->>'state' = 'completed';
  assert public.task_proposal('confirm',replacement) = r;
  task := (r->>'taskId')::uuid;
  assert (select count(*) from public.tasks where family_id = f) = 1;
  assert (select payload is null from public.action_proposals where id = replacement);
  r := public.task_proposal('create',null,f,'tasks.update',task,'{"title":"Neu"}');
  proposal := split_part(r->>'proposalId',':',2)::uuid;
  update public.tasks set title = 'Zwischenstand' where id = task;
  assert public.task_proposal('confirm',proposal)->>'error' = 'CONFLICT';
  assert (select title from public.tasks where id = task) = 'Zwischenstand';
  r := public.task_proposal('create',null,f,'tasks.complete',task,'{"status":"done"}');
  proposal := split_part(r->>'proposalId',':',2)::uuid;
  assert public.task_proposal('confirm',proposal)->>'state' = 'completed';
  assert public.task_proposal('confirm',proposal)->>'state' = 'completed';
  assert (select completed_at is not null from public.tasks where id = task);
  assert (select count(*) from public.tasks where recurrence_parent_id = task) = 1;
  r := public.task_proposal('create',null,f,'tasks.reopen',task,'{"status":"open"}');
  proposal := split_part(r->>'proposalId',':',2)::uuid;
  update public.action_proposals set expires_at = now() where id = proposal;
  assert public.task_proposal('confirm',proposal)->>'state' = 'expired';
  r := public.task_proposal('create',null,f,'tasks.dismiss',task,'{"status":"dismissed"}');
  proposal := split_part(r->>'proposalId',':',2)::uuid;
  assert public.task_proposal('reject',proposal)->>'state' = 'rejected';
  assert public.task_proposal('confirm',proposal)->>'error' = 'CONFLICT';
  r := public.task_proposal('create',null,f,'tasks.reopen',task,'{"status":"open"}');
  proposal := split_part(r->>'proposalId',':',2)::uuid;
  delete from public.family_memberships where user_id = a and family_id = f;
  assert public.task_proposal('confirm',proposal)->>'error' = 'NOT_FOUND';
end;
$$;
rollback;
