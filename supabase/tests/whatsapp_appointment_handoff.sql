\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); f uuid:=gen_random_uuid();
  x uuid:=gen_random_uuid(); y uuid:=gen_random_uuid(); l uuid:=gen_random_uuid();
  ma uuid:=gen_random_uuid(); mb uuid:=gen_random_uuid(); ev uuid:=gen_random_uuid();
  g text[]:=array['tasks.read','tasks.propose']; n bigint; v uuid; snapshot jsonb;
  t text:=repeat('d',64); h text:=repeat('a',64); other text:=repeat('b',64);
begin
  assert not has_function_privilege('authenticated',
    'public.wa_accept_handoff(bigint,uuid,uuid,text,text,uuid,text,uuid,text,uuid,uuid,uuid,jsonb)','execute');
  insert into auth.users(id) values(a),(b);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.family_memberships(family_id,user_id,role) values(f,b,'adult');
  insert into public.family_members(id,family_id,linked_user_id,name) values(ma,f,a,'A'),(mb,f,b,'B');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(x,f,a,'whatsapp','Anna',h,g,g,now()),(y,f,b,'whatsapp','Ben',other,g,g,now());
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted'),(b,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants)
    values('accept',other,y,now(),now()+interval '60 seconds',l,g) returning id into n;
  insert into public.family_memory(family_id,sealed) values(f,'prior') returning revision into v;
  insert into public.calendar_events(id,family_id,title,starts_on,ends_on,created_by,responsible_member_id)
    values(ev,f,'Generalprobe',current_date+3,current_date+3,a,ma);
  select to_jsonb(e) into snapshot from (select id,title,starts_on,ends_on,starts_time,ends_time,all_day,
    location,responsible_member_id,created_by,recurrence,document_id from public.calendar_events where id=ev) e;
  set local role service_role;
  assert not public.wa_accept_handoff(n,l,null,'private','reply',v,'next',a,t,x,ma,mb,snapshot);
  assert not public.wa_accept_handoff(n,l,null,'private','reply',v,'next',a,t,x,mb,ma,snapshot||'{"title":"changed"}');
  assert not public.wa_accept_handoff(n,l,null,'private','reply',gen_random_uuid(),'next',a,t,x,mb,ma,snapshot);
  update public.channel_connections set grants=array['tasks.read'] where id=x;
  assert not public.wa_accept_handoff(n,l,null,'private','reply',v,'next',a,t,x,mb,ma,snapshot);
  update public.channel_connections set grants=g where id=x;
  assert (select responsible_member_id=ma from public.calendar_events where id=ev);
  assert (select sealed='prior' from public.family_memory where family_id=f);
  assert not exists(select from public.wa_partner_outbox where ticket=t);
  assert public.wa_accept_handoff(n,l,null,'private','reply',v,'next',a,t,x,mb,ma,snapshot);
  assert (select responsible_member_id=mb from public.calendar_events where id=ev);
  assert (select sealed='next' from public.family_memory where family_id=f);
  assert (select count(*)=1 from public.wa_partner_outbox where ticket=t);
  assert not public.wa_accept_handoff(n,l,null,'private','reply',v,'next',a,t,x,mb,ma,snapshot);
end $$;
rollback;
