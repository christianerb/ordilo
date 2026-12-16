\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); k uuid:=gen_random_uuid();
  r jsonb; t uuid; body jsonb:='{"title":"Test","recurrence":"weekly","due_date":"2031-02-01"}';
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,name,created_by) values(f,'Test',a);
  insert into public.family_memberships(family_id,user_id,role) values(f,a,'owner') on conflict do nothing;
  perform set_config('request.jwt.claim.sub',a::text,true);
  r:=public.submit_task_form(k,f,null,'tasks.create',body);
  t:=(r#>>'{task,id}')::uuid;
  assert t is not null;
  assert public.submit_task_form(k,f,null,'tasks.create',body)=r;
  assert (select count(*)=1 from public.tasks where family_id=f);
  assert public.submit_task_form(k,f,null,'tasks.create','{"title":"B"}')->>'error'='CONFLICT';
  r:=public.submit_task_form(gen_random_uuid(),null,t,'tasks.update','{"status":"done"}');
  assert r#>>'{task,status}'='done';
  r:=public.submit_task_form(gen_random_uuid(),null,t,'tasks.update','{"recurrence":"monthly"}',array['Test']);
  assert r#>>'{task,tags,0}'='Test';
  assert (select recurrence='monthly' from public.tasks where recurrence_parent_id=t);
  r:=public.submit_task_form(gen_random_uuid(),null,t,'tasks.dismiss','{"status":"dismissed"}');
  assert r#>>'{task,status}'='dismissed';
  r:=public.submit_task_form(gen_random_uuid(),null,t,'tasks.update','{"status":"done"}',null,'2026-01-01Z');
  assert (r#>>'{task,completed_at}')::timestamptz='2026-01-01Z'::timestamptz;
end;
$$;
rollback;
