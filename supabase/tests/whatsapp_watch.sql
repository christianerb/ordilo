\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  due timestamptz; n bigint; click bigint; delivery bigint; l uuid:=gen_random_uuid();
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert not has_function_privilege('authenticated','public.wa_watch(bigint,uuid,text,text,timestamptz,text,text,text,text)','execute');
  due:=date_trunc('hour',now())+interval '2 hours';
  while (due at time zone 'Europe/Berlin')::time not between time '08:01' and time '20:00' loop
    due:=due+interval '1 hour';
  end loop;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('first',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert public.wa_watch(n,l,'prepare','preview',due,repeat('a',64),'body');
  update public.wa_jobs set phase='sent',sent_digest='sent1' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('click',h,b,now(),now()+interval '60 seconds',l,g) returning id into click;
  assert not public.wa_watch(click,l,'confirm','ack',original=>'first',reply_to=>'unrelated');
  assert public.wa_watch(click,l,'confirm','ack',original=>'first',reply_to=>'sent1');
  update public.wa_jobs set phase='sent',sent_digest='sent2' where id=click;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('again',h,b,now(),now()+interval '60 seconds',l,g) returning id into delivery;
  assert not public.wa_watch(delivery,l,'prepare','preview',due,repeat('c',64),'body');
  assert public.wa_remind(delivery,l,'prepare','preview',due,repeat('c',64),'body');
  update public.wa_reminders set send_at=now()+interval '20 seconds' where source=n;
  perform public.wa_release_reminders();
  assert exists(select from public.wa_reminders where source=n and queued);
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('off',h,b,now(),now()+interval '60 seconds',l,g) returning id into click;
  assert public.wa_watch(click,l,'off','stop');
  assert not exists(select from public.wa_reminders where source=n);
  assert exists(select from public.wa_reminders where source=delivery);
end $$;
rollback;
