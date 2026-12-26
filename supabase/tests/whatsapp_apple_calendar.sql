\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  h text:=repeat('b',64); g text[]:=array['tasks.read']; challenge uuid:=gen_random_uuid();
begin
  insert into auth.users(id) values(a);
  insert into public.families(id,created_by,name) values(f,a,'Test');
  insert into public.channel_connections(id,family_id,actor_id,channel,label,subject_digest,requested,grants,activated_at)
    values(b,f,a,'whatsapp','Pilot',h,g,g,now());
  assert not has_table_privilege('authenticated','public.wa_personal_sources','select');
  assert not has_function_privilege('authenticated','public.wa_source_edit(uuid,uuid,text,text,uuid,text)','execute');
  assert public.wa_source_edit(a,b,'begin','gmail',challenge) is null;
  insert into public.user_consents(user_id,ai_data_sharing) values(a,'granted')
    on conflict(user_id) do update set ai_data_sharing='granted';
  assert not has_function_privilege('authenticated','public.wa_apple_snapshot(uuid,uuid,text,uuid,text)','execute');
  assert not public.wa_apple_snapshot(gen_random_uuid(),b,'start',challenge,h);
  assert public.wa_apple_snapshot(a,b,'start',challenge,h);
  assert public.wa_apple_snapshot(a,b,'refresh',challenge,h);
  assert not public.wa_apple_snapshot(a,b,'refresh',gen_random_uuid(),h);
  assert public.wa_apple_snapshot(a,b,'stop',gen_random_uuid());
  assert public.wa_apple_snapshot(a,b,'refresh',challenge,h);
  assert public.wa_apple_snapshot(a,b,'check',challenge);
  assert public.wa_apple_snapshot(a,b,'stop');
  assert not public.wa_apple_snapshot(a,b,'check',challenge);
  assert not public.wa_apple_snapshot(a,b,'refresh',challenge,h);
  assert public.wa_apple_snapshot(a,b,'start',challenge,h);
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert not exists(select from public.wa_personal_sources where binding=b);
  update public.user_consents set ai_data_sharing='granted' where user_id=a;
  assert not public.wa_apple_snapshot(a,b,'refresh',challenge,h);
end $$;
rollback;
