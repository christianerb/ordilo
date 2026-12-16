\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
  k uuid; p uuid; t uuid; r jsonb; h text:=repeat('a',64);
begin
  insert into auth.users(id) values(a),(b);
  insert into public.families(id,name,created_by) values(f,'Test',a),(g,'Test B',b);
  insert into public.family_memberships(family_id,user_id,role)
    values(f,a,'owner'),(f,b,'adult'),(g,b,'owner') on conflict do nothing;
  insert into public.tasks(family_id,title,description,confirmed) values(f,'TÜV','private',true) returning id into t;
  insert into public.tasks(family_id,title,confirmed) values(g,'Other',true),(f,'Hidden',false);
  assert not has_function_privilege('authenticated','public.channel_tasks(uuid,text,text,text,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.stage_channel(uuid,uuid,text,text,text,text[])','execute');
  k:=public.stage_channel(a,f,'mcp',h,'Test',array['tasks.read','tasks.propose']);
  assert public.channel_tasks(k,'mcp',h,'tasks.list','{}')->>'error'='FORBIDDEN';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.manage_channels(f,'allow',k,array['tasks.read'])->>'error'='NOT_FOUND';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.manage_channels(f,'allow',k,array['tasks.read'])#>>'{connections,0,active}'='true';
  assert public.channel_tasks(k,'whatsapp',h,'tasks.list','{}')->>'error'='FORBIDDEN';
  assert public.channel_tasks(k,'mcp',repeat('b',64),'tasks.list','{}')->>'error'='FORBIDDEN';
  r:=public.channel_tasks(k,'mcp',h,'tasks.list','{}');
  assert jsonb_array_length(r->'tasks')=1 and r#>>'{tasks,0,title}'='TÜV';
  assert not ((r#>'{tasks,0}') ?| array['assigned_to','description','document_id','family_id']);
  assert public.channel_tasks(k,'mcp',h,'tasks.create','{"values":{"title":"B"}}')->>'error'='FORBIDDEN';
  perform public.manage_channels(f,'allow',k,array['tasks.read','tasks.propose']);
  insert into public.mcp_grants(code_hash,challenge,client_id,redirect_uri,resource,actor_id,family_id,label,scopes,binding)
    values(repeat('5',64),repeat('x',43),'test','https://test.invalid/callback','https://test.invalid/api/mcp',
      a,f,'Test',array['tasks.read','tasks.propose'],k);
  assert public.channel_tasks(k,'mcp',h,'tasks.update',jsonb_build_object('id',t,'values','{"description":"X"}'::jsonb))->>'error'='INVALID_INPUT';
  r:=public.channel_tasks(k,'mcp',h,'tasks.complete',jsonb_build_object('id',t));
  p:=split_part(r->>'proposalId',':',2)::uuid;
  assert (select status='open' from public.tasks where id=t);
  assert public.mcp_proposal_source(p)->>'client'='Test';
  assert (select expires_at<=valid_until from public.action_proposals join public.mcp_grants
    on binding=connection_id where id=p);
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.mcp_proposal_source(p) is null;
  assert public.task_proposal('confirm',p)->>'error'='NOT_FOUND';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.task_proposal('confirm',p)->>'state'='completed';
  assert public.channel_tasks(k,'mcp',h,'proposal_status',jsonb_build_object('id',p))->>'state'='completed';
  r:=public.channel_tasks(k,'mcp',h,'tasks.create','{"values":{"title":"B"}}');
  p:=split_part(r->>'proposalId',':',2)::uuid;
  perform public.manage_channels(f,'revoke',k);
  assert public.task_proposal('confirm',p)->>'error'='CONFLICT';
  assert public.channel_tasks(k,'mcp',h,'tasks.list','{}')->>'error'='FORBIDDEN';
  k:=public.stage_channel(a,f,'whatsapp',h,'Test',array['tasks.read']);
  assert public.manage_channels(f,'allow',k,array['tasks.propose'])->>'error'='INVALID_INPUT';
  perform public.manage_channels(f,'allow',k,array['tasks.read']);
  delete from public.family_memberships where user_id=a and family_id=f;
  assert public.channel_tasks(k,'whatsapp',h,'tasks.list','{}')->>'error'='FORBIDDEN';
end;
$$;
rollback;
