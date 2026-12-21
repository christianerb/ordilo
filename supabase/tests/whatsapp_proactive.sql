\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid; f uuid; b uuid; first_page uuid[]; v timestamptz;
  d date := (now() at time zone 'UTC')::date;
  g text[] := array['tasks.read'];
  k text;
begin
  assert not has_function_privilege('authenticated','public.wa_proactive_claim(uuid,text,date,timestamptz)','execute');
  assert not has_table_privilege('anon','public.wa_proactive_current','select');
  for i in 1..27 loop
    a:=gen_random_uuid(); f:=gen_random_uuid(); b:=gen_random_uuid();
    insert into auth.users(id) values(a);
    insert into public.families(id,created_by,name) values(f,a,'Test');
    insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
      values(b,f,a,'whatsapp','Pilot',lpad(i::text,64,'0'),g,g,now());
    insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
      on conflict(user_id) do update set ai_data_sharing='granted';
    insert into public.wa_proactive_schedules(binding,morning_enabled,morning_time,timezone)
      values(b,true,to_char((now() at time zone 'UTC') + case when i=1 then interval '1 hour' else interval '0' end,'HH24:MI'),'UTC')
      returning updated_at into v;
  end loop;
  select array_agg(binding order by binding) into first_page from public.wa_proactive_page();
  assert cardinality(first_page)=25;
  assert (select count(*)=1 from public.wa_proactive_page(first_page[25]));
  set local role service_role;
  assert not public.wa_proactive_claim(b,'morning',d,v-interval '1 second');
  assert not public.wa_proactive_claim(b,'weekly',d,v);
  assert public.wa_proactive_claim(b,'morning',d,v);
  assert not public.wa_proactive_claim(b,'morning',d,v);
  k:='proactive:morning:'||b||':'||to_char(d,'YYYY-MM-DD');
  assert public.wa_proactive_push_allowed(a,f,k);
  assert not public.wa_proactive_push_allowed(gen_random_uuid(),f,k);
  reset role;
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert not public.wa_proactive_push_allowed(a,f,k);
end $$;
rollback;
