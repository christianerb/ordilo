-- Run only against an isolated, migrated test database.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); offer jsonb:='{"kind":"confirm","name":"Herbstferien","start":"2027-10-11","end":"2027-10-22"}';
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  assert not has_function_privilege('authenticated','public.wa_holiday(bigint,uuid,text,jsonb,text,text)','execute');
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  for i in 1..4 loop
    insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
      values('offer'||i,h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
    assert public.wa_holiday(n,l,'prepare',offer)=offer;
    update public.wa_jobs set phase='sent',sent_digest='sent'||i where id=n;
    insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
      values('click'||i,h,b,now(),now()+interval '60 seconds',l,g) returning id into n;
    assert public.wa_holiday(n,l,'confirm',null,'offer'||i,'foreign') is null;
    if i=1 then
      assert public.wa_holiday(n,l,'cancel',null,'offer1','sent1')->>'result'='cancelled';
      assert not exists(select from public.calendar_events where family_id=f);
    elsif i=2 then
      assert public.wa_holiday(n,l,'confirm',null,'offer2','sent2')->>'result'='saved';
      assert public.wa_holiday(n,l,'confirm',null,'offer2','sent2')->>'result'='saved';
    elsif i=3 then
      assert public.wa_holiday(n,l,'confirm',null,'offer3','sent3')->>'result'='exists';
    else
      update public.user_consents set ai_data_sharing='declined' where user_id=a;
      update public.user_consents set ai_data_sharing='granted' where user_id=a;
      assert public.wa_holiday(n,l,'confirm',null,'offer4','sent4') is null;
    end if;
  end loop;
  assert (select count(*)=1 from public.calendar_events where family_id=f and starts_on='2027-10-11' and ends_on='2027-10-22' and all_day);
end $$;
rollback;
