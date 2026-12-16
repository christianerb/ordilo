-- MCP uses opaque credentials. Neither an access token nor an authorization
-- code can be recovered from these records. Only the server can exchange them.
create table if not exists public.mcp_grants (
  code_hash text primary key check(code_hash ~ '^[0-9a-f]{64}$'),
  challenge text not null check(challenge ~ '^[a-zA-Z0-9_-]{43}$'),
  client_id text not null,
  redirect_uri text not null,
  resource text not null,
  actor_id uuid not null,
  family_id uuid not null,
  foreign key(family_id,actor_id) references public.family_memberships(family_id,user_id) on delete cascade,
  label text not null,
  scopes text[] not null check(scopes <@ array['tasks.read','tasks.propose'] and 'tasks.read'=any(scopes)),
  valid_until timestamptz not null default now()+interval '2 minutes',
  binding uuid unique references public.channel_connections(id) on delete cascade,
  token_hash text unique check(token_hash ~ '^[0-9a-f]{64}$')
);
create index if not exists mcp_grant_expiry on public.mcp_grants(valid_until);
alter table public.mcp_grants enable row level security;
revoke all on public.mcp_grants from public,anon,authenticated;

create or replace function public.exchange_mcp_code(
  code_digest text, verifier_challenge text, client_name text, callback_uri text,
  audience text, access_digest text, subject_digest text
) returns text[] language plpgsql security invoker set search_path='' as $$
declare
  g public.mcp_grants;
  conn uuid;
begin
  select * into g from public.mcp_grants where code_hash=code_digest and challenge=verifier_challenge
    and client_id=client_name and redirect_uri=callback_uri and resource=audience for update;
  if not found or g.valid_until<=clock_timestamp() then return null; end if;
  if g.binding is not null then
    -- A second successful proof of the same code invalidates its grant.
    update public.channel_connections set revoked_at=now(),grants='{}' where id=g.binding;
    update public.action_proposals set state='rejected',payload=null where connection_id=g.binding and state='pending';
    return null;
  end if;
  conn:=public.stage_channel(g.actor_id,g.family_id,'mcp',subject_digest,g.label,g.scopes);
  if conn is null then return null; end if;
  update public.channel_connections set activated_at=now(),grants=g.scopes where id=conn;
  update public.mcp_grants set binding=conn,token_hash=access_digest,valid_until=now()+interval '1 hour'
    where code_hash=code_digest;
  return g.scopes;
end;
$$;
revoke all on function public.exchange_mcp_code(text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.exchange_mcp_code(text,text,text,text,text,text,text) to service_role;

create or replace function public.resolve_mcp_token(access_digest text,audience text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('binding',c.id,'digest',c.subject_digest,'scopes',c.grants,
    'clientId',g.client_id,'redirectUri',g.redirect_uri)
  from public.mcp_grants g join public.channel_connections c on c.id=g.binding
    and c.actor_id=g.actor_id and c.family_id=g.family_id
  join public.family_memberships m on m.user_id=c.actor_id and m.family_id=c.family_id
  where g.token_hash=access_digest and g.resource=audience and g.valid_until>now()
    and c.channel='mcp' and c.activated_at is not null and c.revoked_at is null
    and c.grants <@ g.scopes and m.role in ('owner','adult');
$$;
revoke all on function public.resolve_mcp_token(text,text) from public,anon,authenticated;
grant execute on function public.resolve_mcp_token(text,text) to service_role;

select cron.schedule('ordilo-expire-mcp','*/5 * * * *',$job$
  update public.channel_connections c set revoked_at=now(),grants='{}'
    from public.mcp_grants g where g.binding=c.id and g.valid_until<=now() and c.revoked_at is null;
  update public.action_proposals p set payload=null,state='expired'
    from public.mcp_grants g where g.binding=p.connection_id and g.valid_until<=now() and p.state='pending';
  delete from public.mcp_grants where valid_until<=now();
$job$);
