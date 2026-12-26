-- Private delegated read access belongs to one active WhatsApp connection.
-- No mailbox contents, calendar contents or plaintext provider grants in DB.
create table if not exists public.wa_personal_sources (
  binding uuid not null references public.channel_connections(id) on delete cascade,
  source text not null check(source in ('gmail','google-calendar','outlook','outlook-calendar')),
  revision uuid not null default gen_random_uuid(),
  sealed text check(length(sealed) between 32 and 32768),
  challenge uuid,
  expires_at timestamptz,
  primary key(binding,source)
);
alter table public.wa_personal_sources enable row level security;
alter table public.wa_personal_sources force row level security;
revoke all on public.wa_personal_sources from public,anon,authenticated;
grant select,insert,update,delete on public.wa_personal_sources to service_role;

create or replace function public.wa_source_edit(
  p_actor uuid,p_binding uuid,p_operation text,p_source text default null,
  p_challenge uuid default null,p_sealed text default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.channel_connections c
    join public.family_memberships m on m.family_id=c.family_id and m.user_id=c.actor_id
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    where c.id=p_binding and c.actor_id=p_actor and c.channel='whatsapp' and c.activated_at is not null
      and c.revoked_at is null and m.role in ('owner','adult') and 'tasks.read'=any(c.grants)
    for share of c,m,u;
  if not found then return null; end if;
  if p_operation='begin' and p_challenge is not null then
    insert into public.wa_personal_sources(binding,source,challenge,expires_at)
      values(p_binding,p_source,p_challenge,now()+interval '10 minutes')
      on conflict(binding,source) do update set challenge=excluded.challenge,expires_at=excluded.expires_at;
  elsif p_operation='finish' and p_sealed is not null then
    update public.wa_personal_sources set sealed=p_sealed,revision=gen_random_uuid(),challenge=null,expires_at=null
      where binding=p_binding and source=p_source and challenge=p_challenge and expires_at>now();
    if not found then return null; end if;
  elsif p_operation='disconnect' then
    delete from public.wa_personal_sources where binding=p_binding and source=p_source;
  elsif p_operation is distinct from 'list' then return null;
  end if;
  return jsonb_build_object('linked',array(select source from public.wa_personal_sources
    where binding=p_binding and sealed is not null order by source));
end;
$$;
revoke all on function public.wa_source_edit(uuid,uuid,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.wa_source_edit(uuid,uuid,text,text,uuid,text) to service_role;

create or replace function public.wa_forget_sources()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='channel_connections' then
    delete from public.wa_personal_sources where binding=old.id;
  elsif tg_table_name='family_memberships' then
    delete from public.wa_personal_sources s using public.channel_connections c
      where c.id=s.binding and c.family_id=old.family_id and c.actor_id=old.user_id;
  else
    delete from public.wa_personal_sources s using public.channel_connections c
      where c.id=s.binding and c.actor_id=old.user_id;
  end if;
  return null;
end;
$$;
revoke all on function public.wa_forget_sources() from public,anon,authenticated;
drop trigger if exists wa_source_binding_reset on public.channel_connections;
create trigger wa_source_binding_reset after update on public.channel_connections
  for each row when ((old.actor_id,old.family_id,old.subject_digest,old.activated_at,old.revoked_at,old.grants)
  is distinct from (new.actor_id,new.family_id,new.subject_digest,new.activated_at,new.revoked_at,new.grants))
  execute function public.wa_forget_sources();
drop trigger if exists wa_source_ownership_reset on public.family_memberships;
create trigger wa_source_ownership_reset after update on public.family_memberships
  for each row when ((old.role,old.family_id,old.user_id) is distinct from (new.role,new.family_id,new.user_id))
  execute function public.wa_forget_sources();
drop trigger if exists wa_source_consent_reset on public.user_consents;
create trigger wa_source_consent_reset after update on public.user_consents
  for each row when ((old.ai_data_sharing,old.user_id) is distinct from (new.ai_data_sharing,new.user_id))
  execute function public.wa_forget_sources();
drop trigger if exists wa_source_consent_delete on public.user_consents;
create trigger wa_source_consent_delete after delete on public.user_consents
  for each row execute function public.wa_forget_sources();
