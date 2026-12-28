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
  assert public.wa_source_edit(gen_random_uuid(),b,'begin','gmail',challenge) is null;
  assert public.wa_source_edit(a,b,'begin','gmail',challenge)='{"linked":[]}'::jsonb;
  assert public.wa_source_edit(a,b,'finish','outlook',challenge,h) is null;
  assert public.wa_source_edit(a,b,'finish','gmail',gen_random_uuid(),h) is null;
  assert public.wa_source_edit(a,b,'finish','gmail',challenge,h)='{"linked":["gmail"]}'::jsonb;
  assert public.wa_source_edit(a,b,'finish','gmail',challenge,h) is null;
  assert public.wa_source_edit(a,b,'disconnect','gmail')='{"linked":[]}'::jsonb;
  perform public.wa_source_edit(a,b,'begin','gmail',challenge);
  update public.wa_personal_sources set expires_at=now() where binding=b;
  assert public.wa_source_edit(a,b,'finish','gmail',challenge,h) is null;
  perform public.wa_source_edit(a,b,'begin','outlook',challenge);
  update public.user_consents set ai_data_sharing='declined' where user_id=a;
  assert not exists(select from public.wa_personal_sources where binding=b);
  update public.user_consents set ai_data_sharing='granted' where user_id=a;
  assert public.wa_source_edit(a,b,'finish','outlook',challenge,h) is null;
  perform public.wa_source_edit(a,b,'begin','outlook',challenge);
  perform public.wa_source_edit(a,b,'finish','outlook',challenge,h);
  update public.channel_connections set revoked_at=now(),grants='{}' where id=b;
  assert not exists(select from public.wa_personal_sources where binding=b);
end $$;
rollback;
