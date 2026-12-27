-- Run only against an isolated, migrated test database.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); original text:=repeat('a',64); changed text:=repeat('c',64);
  cmd jsonb:='{"action":"create","title":"Bouldern","day":"2027-04-12","start":"11:30","end":"14:30","repeat":"none"}';
begin
  assert not has_function_privilege('authenticated','public.wa_calendar(bigint,uuid,text,text,text,text,jsonb)','execute');
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('first',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_calendar(n,l,'prepare',cipher=>original)='prepared';
  update public.wa_jobs set phase='sent',sent_digest='preview' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('second',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_calendar(n,l,'followup')::jsonb=jsonb_build_object('source','first','cipher',original);
  assert public.wa_calendar(n,l,'followup',reply_to=>'foreign') is null;
  assert public.wa_calendar(n,gen_random_uuid(),'followup') is null;
  assert public.wa_calendar(n,l,'revise','foreign',null,changed) is null;
  assert public.wa_calendar(n,l,'revise',null,null,changed) is null;
  update public.wa_jobs set received_at=now()-interval '16 minutes' where event_key='first';
  assert public.wa_calendar(n,l,'followup') is null;
  assert public.wa_calendar(n,l,'revise','first','preview',changed) is null;
  update public.wa_jobs set received_at=now() where event_key='first';
  update public.wa_jobs set phase='sent',sent_digest='new-topic' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('third',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_calendar(n,l,'followup') is null;
  assert public.wa_calendar(n,l,'followup',reply_to=>'preview')::jsonb->>'source'='first';
  update public.channel_connections set grants=array['tasks.read'] where id=b;
  assert public.wa_calendar(n,l,'followup',reply_to=>'preview') is null;
  assert public.wa_calendar(n,l,'revise','first','preview',changed) is null;
  update public.channel_connections set grants=g where id=b;
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert public.wa_calendar(n,l,'followup',reply_to=>'preview') is null;
  assert public.wa_calendar(n,l,'revise','first','preview',changed) is null;
  update public.user_consents set ai_data_sharing='granted' where user_id=a;
  assert public.wa_calendar(n,l,'revise','first','preview',changed)='prepared';
  -- Simulate losing the revise response before the outbox checkpoint.
  assert public.wa_calendar(n,l,'resume') is null;
  update public.wa_jobs set attempts=2,lease=gen_random_uuid() where id=n;
  assert public.wa_calendar(n,l,'resume') is null;
  select lease into l from public.wa_jobs where id=n;
  assert public.wa_calendar(n,l,'resume')=changed;
  update public.wa_jobs set received_at=now()-interval '16 minutes' where id=n;
  assert public.wa_calendar(n,l,'resume')='expired';
  update public.wa_jobs set received_at=now() where id=n;
  assert public.wa_calendar(n,l,'read','first','preview') is null;
  assert public.wa_calendar(n,l,'apply','first','preview',original,cmd) is null;
  assert public.wa_calendar(n,l,'revise','first','preview',original) is null;
  assert not exists(select from public.calendar_events where family_id=f);
  update public.wa_jobs set phase='sent',sent_digest='revised' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('fourth',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_calendar(n,l,'read','third','revised')=changed;
  assert public.wa_calendar(n,l,'apply','third','revised',changed,cmd)='created';
  assert public.wa_calendar(n,l,'apply','third','revised',changed,cmd)='created';
  assert (select count(*)=1 from public.calendar_events where family_id=f and ends_time='14:30');
end $$;
rollback;
