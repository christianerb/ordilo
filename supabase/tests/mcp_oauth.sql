\set ON_ERROR_STOP on
begin;
do $$
declare
  actor uuid:=gen_random_uuid(); family uuid:=gen_random_uuid();
  code text:=repeat('1',64); challenge text:=repeat('x',43); token text:=repeat('2',64);
  resource text:='https://test.invalid/api/mcp'; redirect text:='https://client.invalid/callback';
  c uuid; granted text[];
begin
  assert not has_table_privilege('authenticated','public.mcp_grants','select');
  assert not has_function_privilege('authenticated','public.resolve_mcp_token(text,text)','execute');
  assert not has_function_privilege('anon','public.exchange_mcp_code(text,text,text,text,text,text,text)','execute');
  insert into auth.users(id) values(actor);
  insert into public.families(id,created_by,name) values(family,actor,'Test');
  insert into public.family_memberships(family_id,user_id,role) values(family,actor,'owner') on conflict do nothing;
  insert into public.mcp_grants(code_hash,challenge,client_id,redirect_uri,resource,actor_id,family_id,label,scopes)
    values(code,challenge,'test',redirect,resource,actor,family,'Test',array['tasks.read']);
  assert public.exchange_mcp_code(code,'wrong','test',redirect,resource,token,code) is null;
  assert public.exchange_mcp_code(code,challenge,'other',redirect,resource,token,code) is null;
  assert public.exchange_mcp_code(code,challenge,'test',redirect||'x',resource,token,code) is null;
  assert public.exchange_mcp_code(code,challenge,'test',redirect,'other',token,code) is null;
  granted:=public.exchange_mcp_code(code,challenge,'test',redirect,resource,token,code);
  assert granted=array['tasks.read'];
  assert public.resolve_mcp_token(token,'other') is null;
  c:=(public.resolve_mcp_token(token,resource)->>'binding')::uuid;
  assert c is not null;
  assert public.channel_tasks(c,'mcp',code,'tasks.list','{}')->'tasks'='[]'::jsonb;
  assert public.channel_tasks(c,'mcp',code,'tasks.create','{"values":{"title":"X"}}')->>'error'='FORBIDDEN';
  assert public.exchange_mcp_code(code,challenge,'test',redirect,resource,token,code) is null;
  assert public.resolve_mcp_token(token,resource) is null;
  insert into public.mcp_grants(code_hash,challenge,client_id,redirect_uri,resource,actor_id,family_id,label,scopes)
    values(repeat('3',64),challenge,'test',redirect,resource,actor,family,'Test',array['tasks.read']);
  token:=repeat('4',64);
  perform public.exchange_mcp_code(repeat('3',64),challenge,'test',redirect,resource,token,token);
  c:=(public.resolve_mcp_token(token,resource)->>'binding')::uuid;
  assert c is not null;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform public.manage_channels(family,'revoke',c);
  assert public.resolve_mcp_token(token,resource) is null;
  update public.mcp_grants set valid_until=now() where binding=c;
  assert public.resolve_mcp_token(token,resource) is null;
end;
$$;
rollback;
