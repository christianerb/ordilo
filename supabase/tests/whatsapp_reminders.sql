\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; click bigint; delivery bigint; l uuid:=gen_random_uuid();
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert not has_function_privilege('authenticated','public.wa_release_reminders()','execute');
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('first',h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
  assert not public.wa_remind(n,l,'prepare','preview',now()+interval '25 hours',repeat('a',64),'body');
  assert public.wa_remind(n,l,'prepare','preview',now()+interval '1 hour',repeat('a',64),'body');
  update public.wa_jobs set lease=l,available_at=now()+interval '60 seconds' where id=n;
  update public.channel_connections set grants=grants where id=b;
  update public.family_memberships set role=role where user_id=a and family_id=f;
  update public.user_consents set ai_data_sharing='granted' where user_id=a;
  assert public.wa_reminder_active(n,l);
  update public.wa_reminders set send_at=now()+interval '40 seconds' where source=n;
  assert public.wa_reminder_deadline(n,l)=now()+interval '10 seconds';
  update public.wa_reminders set send_at=now()+interval '30 seconds' where source=n;
  assert not public.wa_reminder_active(n,l);
  update public.wa_reminders set send_at=now()+interval '1 hour' where source=n;
  begin
    update public.user_consents set ai_data_sharing='declined' where user_id=a;
    update public.user_consents set ai_data_sharing='granted' where user_id=a;
    assert not public.wa_reminder_active(n,l);
    raise exception 'rollback preview' using errcode='Z0001';
  exception when sqlstate 'Z0001' then null;
  end;
  update public.wa_jobs set phase='sent',sent_digest='sent1' where id=n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('click',h,b,now(),now()+interval '60 seconds',l,g) returning id into click;
  assert not public.wa_remind(click,l,'confirm','ack',original=>'first',reply_to=>'unrelated');
  update public.wa_reminders set send_at=now()+interval '10 seconds' where source=n;
  assert not public.wa_remind(click,l,'confirm','ack',original=>'first',reply_to=>'sent1');
  update public.wa_reminders set send_at=now()+interval '1 hour' where source=n;
  assert public.wa_remind(click,l,'confirm','ack',original=>'first',reply_to=>'sent1');
  assert not public.wa_remind(click,l,'confirm','ack',original=>'first',reply_to=>'sent1');
  update public.wa_jobs set lease=l,available_at=now()+interval '60 seconds' where id=click;
  assert public.wa_reminder_active(click,l);
  begin
    update public.user_consents set ai_data_sharing='declined' where user_id=a;
    update public.user_consents set ai_data_sharing='granted' where user_id=a;
    assert not public.wa_reminder_active(click,l);
    raise exception 'rollback ack' using errcode='Z0001';
  exception when sqlstate 'Z0001' then null;
  end;
  update public.wa_reminders set send_at=now()+interval '20 seconds' where source=n;
  perform public.wa_release_reminders();
  assert not exists(select from public.wa_jobs where event_key=repeat('a',64));
  update public.wa_jobs set phase='sent',sent_digest='sent2' where id=click;
  update public.wa_reminders set send_at=now()+interval '31 seconds' where source=n;
  perform public.wa_release_reminders();
  assert public.wa_claim_reminder() is null;
  assert not exists(select from public.wa_jobs where event_key=repeat('a',64));
  update public.wa_reminders set send_at=now()+interval '20 seconds' where source=n;
  perform public.wa_release_reminders();
  perform public.wa_release_reminders();
  select id into strict delivery from public.wa_jobs where event_key=repeat('a',64) and phase='outbox' and payload='body';
  assert not has_function_privilege('authenticated','public.wa_claim_reminder()','execute');
  l := (public.wa_claim_reminder()->>'lease')::uuid;
  assert l is not null and public.wa_claim_reminder() is null;
  update public.wa_reminders set send_at=now() where source=n;
  assert not public.wa_reminder_active(delivery,l);
  update public.wa_reminders set send_at=now()+interval '20 seconds' where source=n;
  assert public.wa_reminder_active(delivery,l);
  assert public.wa_reminder_deadline(delivery,l)=now()+interval '20 seconds';
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  update public.user_consents set ai_data_sharing='granted' where user_id=a;
  assert not public.wa_reminder_active(delivery,l);
end $$;
rollback;
