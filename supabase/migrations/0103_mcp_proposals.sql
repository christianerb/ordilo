-- An invitation to review cannot outlive the access token that proposed it.
create or replace function public.limit_mcp_preview() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  until_at timestamptz;
begin
  select valid_until into until_at from public.mcp_grants where binding=new.connection_id;
  if found then
    new.expires_at:=least(new.expires_at,until_at);
  elsif exists(select 1 from public.channel_connections where id=new.connection_id and channel='mcp') then
    raise exception 'Missing MCP grant';
  end if;
  return new;
end;
$$;
drop trigger if exists limit_mcp_preview on public.action_proposals;
create trigger limit_mcp_preview before insert on public.action_proposals
  for each row when (new.connection_id is not null) execute function public.limit_mcp_preview();

-- Only the signed-in proposal owner sees the source and family on the
-- confirmation screen. The link carries no authentication.
create or replace function public.mcp_proposal_source(proposal uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('client',c.label,'family',f.name,'clientId',g.client_id,
                            'redirect',g.redirect_uri,'resource',g.resource)
  from public.action_proposals p
    join public.channel_connections c on c.id=p.connection_id and c.actor_id=p.actor_id and c.family_id=p.family_id
    join public.families f on f.id=p.family_id
    join public.mcp_grants g on g.binding=c.id
    join public.family_memberships m on m.user_id=c.actor_id and m.family_id=c.family_id
  where p.id=proposal and p.actor_id=auth.uid() and m.role in ('owner','adult')
    and c.channel='mcp' and c.revoked_at is null and c.activated_at is not null
    and 'tasks.propose'=any(c.grants) and g.valid_until>now();
$$;
revoke all on function public.mcp_proposal_source(uuid) from public,anon;
grant execute on function public.mcp_proposal_source(uuid) to authenticated;
