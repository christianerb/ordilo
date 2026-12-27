-- Disposable fixture. Verify both steps with a real lease and consent.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read','tasks.propose'];
  n bigint; l uuid:=gen_random_uuid(); other bigint; tail bigint; j jsonb;
  combined text:=repeat('x',90);
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  insert into public.wa_jobs(event_key,subject,binding,received_at,available_at,lease,grants,payload)
    values('first',h,b,now(),now()+interval '60 seconds',l,g,'cipher1') returning id into n;
  insert into public.wa_jobs(event_key,subject,binding,received_at,grants,payload) values
    ('second',h,b,now(),g,'cipher2'),('third',h,b,now(),g,'cipher3'),
    ('fourth',h,b,now(),array['tasks.read'],'cipher4'),('fifth',h,b,now(),g,'cipher5');
  select id into other from public.wa_jobs where event_key='second';
  select id into tail from public.wa_jobs where event_key='third';
  assert not has_function_privilege('authenticated','public.wa_fragments(bigint,uuid,text,text[],text)','execute');
  assert not has_function_privilege('anon','public.wa_fragments(bigint,uuid,text,text[],text)','execute');
  assert public.wa_fragments(n,l,'cipher1') is null;
  update public.wa_jobs set reserved=true where id=n;
  assert public.wa_fragments(n,l,'cipher1') is null;
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert public.wa_fragments(n,gen_random_uuid(),'cipher1') is null;
  assert public.wa_fragments(n,l,'old') is null;
  update public.wa_jobs set reserved=false where id=n;
  assert public.wa_fragments(n,l,'cipher1') is null;
  update public.wa_jobs set reserved=true where id=n;
  j:=public.wa_fragments(n,l,'cipher1');
  assert jsonb_array_length(j)=2 and j->0->>'event'='second' and j->1->>'payload'='cipher3';
  assert public.wa_fragments(n,l,'cipher1',array['third'],combined) is null;
  assert public.wa_fragments(n,l,'cipher1',array['second','third','fourth'],combined) is null;
  update public.wa_jobs set received_at=now()+interval '9 seconds' where id=other;
  assert public.wa_fragments(n,l,'cipher1')='[]';
  update public.wa_jobs set received_at=now(),attempts=1 where id=other;
  assert public.wa_fragments(n,l,'cipher1')='[]';
  update public.wa_jobs set attempts=0,reserved=true where id=other;
  assert public.wa_fragments(n,l,'cipher1')='[]';
  update public.wa_jobs set reserved=false,lease=gen_random_uuid() where id=other;
  assert public.wa_fragments(n,l,'cipher1')='[]';
  update public.wa_jobs set lease=null,queued_at=clock_timestamp()+interval '9 seconds' where id=other;
  assert public.wa_fragments(n,l,'cipher1')='[]';
  update public.wa_jobs set queued_at=(select queued_at from public.wa_jobs where id=n) where id=other;
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert public.wa_fragments(n,l,'cipher1',array['second'],combined) is null;
  update public.user_consents set ai_data_sharing='granted' where user_id=a;
  assert (select payload='cipher2' and phase='inbox' from public.wa_jobs where id=other);
  assert public.wa_fragments(n,l,'cipher1',array['second'],combined)='true'::jsonb;
  assert (select payload is null and phase='joined' and batch_id=n from public.wa_jobs where id=other);
  assert (select payload=combined and lease=l and phase='inbox' from public.wa_jobs where id=n);
  assert public.wa_fragments(n,l,'cipher1',array['second'],combined) is null;
  assert public.wa_fragments(n,l,combined)->0->>'event'='third';
  assert public.wa_fragments(n,l,combined,array['third'],combined||'2')='true'::jsonb;
  assert (select phase='joined' from public.wa_jobs where id=tail);
  assert public.wa_fragments(n,l,combined||'2')='[]';
  assert not public.wa_enqueue('second',h,now(),'dup','text',null,'test');
  assert public.wa_finish(n,l,'outbox','only-reply');
end $$;
rollback;
