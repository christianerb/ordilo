-- Disposable migrated database only. Two bindings share the same family.
\set ON_ERROR_STOP on
begin;
do $$
declare
  actor uuid:=gen_random_uuid(); family uuid:=gen_random_uuid();
  pilot uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid();
  claim_id uuid:=gen_random_uuid(); n bigint; x text;
begin
  assert not has_table_privilege('authenticated','public.wa_pilot_windows','select');
  assert not has_table_privilege('anon','public.wa_pilot_windows','insert');
  assert not has_table_privilege('service_role','public.wa_pilot_windows','insert');
  assert not has_column_privilege('service_role','public.wa_pilot_windows','expires_at','update');
  insert into auth.users(id) values(actor);
  insert into public.families(id,created_by,name) values(family,actor,'Pilot');
  insert into public.family_memberships(family_id,user_id,role) values(family,actor,'owner') on conflict do nothing;
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    select id,family,actor,'whatsapp','Pilot',repeat(digit,64),array['tasks.read'],array['tasks.read'],now()
      from (values (pilot,'1'),(other_id,'2')) as ids(id,digit);
  begin
    insert into public.wa_pilot_windows(binding,expires_at) values(pilot,statement_timestamp()+interval '3 hours');
    raise exception 'Accepted an overlong window';
  exception when check_violation then null;
  end;
  insert into public.wa_pilot_windows(binding,expires_at,used) values(pilot,statement_timestamp()+interval '1 hour',99);
  set local role service_role;
  begin
    update public.wa_pilot_windows set used=0 where binding=pilot;
    raise exception 'Accepted a refill';
  exception when check_violation then null;
  end;
  reset role;
  foreach x in array array['other','old','expired','revoked','last','exhausted'] loop
    if x='expired' then
      update public.wa_pilot_windows set starts_at=now()-interval '1 hour',expires_at=now()-interval '1 second';
    elsif x='revoked' then
      update public.wa_pilot_windows set starts_at=statement_timestamp(),expires_at=statement_timestamp()+interval '1 hour';
      update public.channel_connections set revoked_at=now() where id=pilot;
    elsif x='last' then
      update public.channel_connections set revoked_at=null where id=pilot;
    end if;
    insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
      select x,subject_digest,id,case when x='old' then now()-interval '1 day'
        when x='expired' then now()-interval '30 minutes' else clock_timestamp() end,
        now()+interval '1 minute',claim_id,grants from public.channel_connections
        where id=case when x='other' then other_id else pilot end returning id into n;
    set local role service_role;
    assert public.wa_reserve(n,gen_random_uuid(),1) is null;
    if x in ('other','last') then
      assert public.wa_reserve(n,claim_id,1)='{}';
      assert public.wa_reserve(n,claim_id,1) is null;
    elsif x='revoked' then
      assert public.wa_reserve(n,claim_id,1) is null;
    else
      assert public.wa_reserve(n,claim_id,1)='{"limited":true}';
    end if;
    reset role;
    assert (select used from public.wa_pilot_windows where binding=pilot)=
      (case when x in ('last','exhausted') then 100 else 99 end);
    assert (select message_count from public.chat_usage where family_id=family)=1;
  end loop;
end;
$$;
rollback;
