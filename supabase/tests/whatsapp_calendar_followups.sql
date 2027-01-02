-- Run only against an isolated, migrated test database.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; doc uuid; l uuid:=gen_random_uuid(); original text:=repeat('a',64); changed text:=repeat('c',64);
  cmd jsonb:='{"action":"create","title":"Bouldern","day":"2027-04-12","start":"11:30","end":"14:30","repeat":"none"}';
begin
  assert not has_function_privilege('authenticated','public.wa_calendar(bigint,uuid,text,text,text,text,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.wa_card_file(bigint)','execute');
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
  -- Only a separately delivered button can act on a mixed request.
  update public.wa_jobs set phase='sent' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,reserved)
    values('mixed',h,b,now(),now()+interval '60 seconds',l,g,true) returning id into n;
  assert public.wa_split(n,l,jsonb_build_array(
    jsonb_build_object('key','task-child','payload',original),
    jsonb_build_object('key','event-child','payload',changed)));
  update public.wa_jobs set lease=l,available_at=now()+interval '60 seconds'
    where event_key='event-child' returning id into n;
  assert public.wa_calendar(n,l,'prepare',cipher=>changed)='prepared';
  assert public.wa_calendar(n,l,'lookup',command=>cmd) is null;
  assert public.wa_calendar(n,l,'apply','event-child','event-card',changed,cmd) is null;
  update public.wa_jobs set phase='sent',sent_digest='event-card' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('confirm-event',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  cmd:=cmd||'{"title":"Feier","location":"Hüpfpark, Wolkenweg 5"}'::jsonb;
  assert public.wa_calendar(n,l,'apply','event-child','task-card',changed,cmd) is null;
  cmd:=cmd||'{"start":null,"end":null}'::jsonb;
  assert public.wa_calendar(n,l,'apply','event-child','event-card',changed,cmd)='created';
  assert (select count(*)=1 from public.calendar_events where family_id=f and title='Feier'
    and location='Hüpfpark, Wolkenweg 5' and all_day and starts_time is null and ends_time is null);
  update public.wa_jobs set phase='sent' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('add-time',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  cmd:=(public.wa_calendar(n,l,'lookup',command=>cmd)::jsonb->0);
  assert cmd->>'location'='Hüpfpark, Wolkenweg 5';
  cmd:=cmd||'{"action":"move","oldStart":null,"oldEnd":null,"oldDay":"2027-04-12",
    "start":"14:30","end":"16:30","repeat":"none"}'::jsonb;
  assert public.wa_calendar(n,l,'prepare',cipher=>original)='prepared';
  update public.wa_jobs set phase='sent',sent_digest='move-card' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('confirm-time',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_calendar(n,l,'apply','add-time','move-card',original,cmd||'{"location":"Elsewhere"}'::jsonb) is null;
  assert public.wa_calendar(n,l,'apply','add-time','move-card',original,cmd)='moved';
  assert (select count(*)=1 from public.calendar_events where family_id=f and title='Feier'
    and not all_day and starts_time='14:30' and ends_time='16:30');
  -- The follow-up can arrive before processing of the first message finishes.
  update public.wa_jobs set phase='sent' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,reserved)
    values('queued-mix',h,b,now(),now()+interval '60 seconds',l,g,true) returning id into n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('queued-edit',h,b,now(),now()+interval '60 seconds',l,g);
  assert public.wa_split(n,l,jsonb_build_array(
    jsonb_build_object('key','queued-task','payload',original),
    jsonb_build_object('key','queued-event','payload',changed)));
  update public.wa_jobs set lease=l,available_at=now()+interval '60 seconds'
    where event_key='queued-event' returning id into n;
  assert public.wa_calendar(n,l,'prepare',cipher=>original)='prepared';
  update public.wa_jobs set phase='sent',sent_digest='queued-card' where id=n;
  select id into n from public.wa_jobs where event_key='queued-edit';
  assert public.wa_calendar(n,l,'revise','queued-event',null,changed)='prepared';
  assert (select calendar_cipher is null from public.wa_jobs where event_key='queued-event');
  update public.wa_jobs set phase='dead' where binding=b and phase in ('inbox','outbox');
  -- Two photos ask independently. Each card lasts as long as its photo can be
  -- read, and only a new card for the same photo replaces it.
  for i in 1..2 loop
    insert into public.documents(id,family_id,uploaded_by,status,file_url,original_filename,mime_type)
      values(gen_random_uuid(),f,a,'analyzed','x','x','image/png') returning id into doc;
    insert into public.wa_jobs(event_key,subject,binding,received_at,phase,sent_digest,grants,file_ref)
      values('photo-'||i,h,b,now()-interval '40 minutes','sent','photo-receipt-'||i,g,doc) returning id into n;
    insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,file_origin)
      values('photo-card-'||i,h,b,now()-interval '40 minutes',now()+interval '60 seconds',l,g,n) returning id into n;
    assert public.wa_card_file(n)=doc;
    assert public.wa_calendar(n,l,'prepare',cipher=>case i when 1 then original else changed end)='prepared';
    update public.wa_jobs set phase='sent',sent_digest='photo-sent-'||i where id=n;
  end loop;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('later-draft',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_calendar(n,l,'prepare',cipher=>original)='prepared';
  update public.wa_jobs set phase='sent',sent_digest='later-draft' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('tap-first-photo',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  cmd:='{"action":"create","title":"Kletterfest","day":"2027-05-12","start":"11:30","end":"13:45","repeat":"none"}';
  assert public.wa_calendar(n,l,'read','photo-card-1','photo-sent-1')=original;
  assert public.wa_calendar(n,l,'apply','photo-card-1','photo-sent-1',original,cmd)='created';
  assert (select calendar_cipher is null from public.wa_jobs where event_key='photo-card-1');
  update public.wa_jobs set phase='sent',sent_digest='tapped' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,file_origin)
    select 'photo-again',h,b,now(),now()+interval '60 seconds',l,g,id from public.wa_jobs where event_key='photo-2'
    returning id into n;
  assert public.wa_calendar(n,l,'read','photo-card-2','photo-sent-2')=changed;
  assert public.wa_calendar(n,l,'prepare',cipher=>original)='prepared';
  assert (select calendar_cipher is null from public.wa_jobs where event_key='photo-card-2');
  assert (select calendar_cipher=original from public.wa_jobs where event_key='later-draft');
  update public.wa_jobs set phase='sent',sent_digest='photo-again' where id=n;
  update public.wa_jobs set received_at=now()-interval '25 hours' where event_key in ('photo-2','photo-again');
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('too-late',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_calendar(n,l,'read','photo-again','photo-again') is null;
end $$;
rollback;
