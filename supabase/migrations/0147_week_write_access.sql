-- Require the editing grant for inbound mutations and the entire lifetime
-- of a guest pass. Retain the ability to revoke with read-only access.
-- Authenticate on every read and write. An operation is acknowledged only in
-- the same transaction that stores its result. Retries never apply it twice.
create or replace function public.family_week(
  p_family uuid, p_actor uuid, p_operation text default null,
  p_expected uuid default null, p_sealed text default null,
  p_job bigint default null, p_claim uuid default null, p_legacy uuid default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  current_state public.week_state%rowtype;
  version_id uuid;
  legacy public.family_memory%rowtype;
  channel jsonb;
  duplicate boolean := false;
begin
  if p_family is null or p_actor is null then return null; end if;
  if p_sealed is not null then
    perform pg_advisory_xact_lock(hashtextextended('week/'||p_family::text,0));
  end if;
  perform 1 from public.family_memberships where user_id=p_actor and family_id=p_family
    and role in ('owner','adult') for share;
  if not found then return null; end if;
  if p_job is not null or p_claim is not null then
    if p_sealed is not null then
      perform 1 from public.wa_jobs j
        join public.channel_connections c on c.id=j.binding
        join public.user_consents u on u.user_id=c.actor_id
        where j.id=p_job and j.lease=p_claim and j.phase='inbox'
          and 'tasks.propose'=any(j.grants) and u.ai_data_sharing='granted'
        for share of j,c,u;
      if not found then return null; end if;
    end if;
    channel := public.wa_authority(p_job,p_claim);
    if channel is null or (channel->>'actor')::uuid is distinct from p_actor
      or (channel->>'family')::uuid is distinct from p_family
      or public.wa_memory_read(p_job,p_claim) is null then return null; end if;
  end if;
  select * into current_state from public.week_state where family_id=p_family;
  if current_state.revision is null then
    select * into legacy from public.family_memory where family_id=p_family for share;
  end if;
  if p_operation is not null then
    select exists(select from public.week_operations where family_id=p_family and actor_id=p_actor
      and operation=p_operation) into duplicate;
  end if;
  if p_sealed is not null and not duplicate then
    if p_operation is null then return null; end if;
    if current_state.revision is distinct from p_expected or
       (current_state.revision is null and legacy.revision is distinct from p_legacy) then
      return jsonb_build_object('conflict',true);
    end if;
    version_id:=gen_random_uuid();
    insert into public.week_state(family_id,revision,sealed) values(p_family,version_id,p_sealed)
      on conflict(family_id) do update set revision=excluded.revision,sealed=excluded.sealed;
    insert into public.week_versions(family_id,revision) values(p_family,version_id)
      on conflict(family_id) do update set revision=excluded.revision;
    insert into public.week_operations(family_id,actor_id,operation) values(p_family,p_actor,p_operation);
    delete from public.week_operations where family_id=p_family and created_at<now()-interval '90 days';
    return jsonb_build_object('revision',version_id);
  end if;
  return jsonb_build_object('revision',current_state.revision,'sealed',current_state.sealed,
    'duplicate',duplicate,'legacy',legacy.sealed,'legacy_revision',legacy.revision);
end $$;
revoke all on function public.family_week(uuid,uuid,text,uuid,text,bigint,uuid,uuid) from public,anon,authenticated;
grant execute on function public.family_week(uuid,uuid,text,uuid,text,bigint,uuid,uuid) to service_role;

create or replace function public.manage_week_pass(
 p_family uuid,p_actor uuid,p_action text,p_hash text default null,p_day date default null,
 p_job bigint default null,p_claim uuid default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 linked uuid;
 deadline timestamptz;
begin
 if p_action not in ('issue','revoke','status') or p_action is null then return null; end if;
 if public.family_week(p_family,p_actor,p_job=>p_job,p_claim=>p_claim) is null then return null; end if;
 if p_job is not null then
  select j.binding into linked from public.wa_jobs j
    join public.channel_connections c on c.id=j.binding
    join public.user_consents u on u.user_id=c.actor_id
    where j.id=p_job and j.lease=p_claim and c.grants=j.grants
      and c.revoked_at is null and u.ai_data_sharing='granted'
      and (p_action='status' or j.phase='inbox')
      and (p_action='revoke' or 'tasks.propose'=any(c.grants))
    for share of j,c,u;
  if linked is null then return null; end if;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('week-link/'||p_family::text,0));
 if p_action='revoke' then
   delete from public.week_passes where family_id=p_family;
   return jsonb_build_object('active',false);
 end if;
 if p_action='issue' then
   if p_day is null or p_hash is null or p_day<(now() at time zone 'Europe/Berlin')::date
    or p_day>(now() at time zone 'Europe/Berlin')::date+90 then return null; end if;
   insert into public.week_passes(family_id,actor_id,binding,fingerprint,through_day,expires_at)
    values(p_family,p_actor,linked,p_hash,p_day,now()+interval '12 hours')
    on conflict(family_id,actor_id) do update set
    binding=excluded.binding,fingerprint=excluded.fingerprint,through_day=excluded.through_day,
    expires_at=case when week_passes.fingerprint=excluded.fingerprint then week_passes.expires_at else excluded.expires_at end;
 end if;
 select expires_at into deadline from public.week_passes where family_id=p_family and actor_id=p_actor
  and (p_hash is null or fingerprint=p_hash) and expires_at>now();
 return jsonb_build_object('active',deadline is not null,'expires',deadline);
end $$;

-- Keep the pass locked during compare-and-swap. No guest can directly supply
-- an actor or a family, extend a pass or execute a planner command via SQL.
create or replace function public.week_pass_state(
 p_hash text,p_operation uuid default null,p_sealed text default null,p_expected uuid default null,p_legacy uuid default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 pass public.week_passes%rowtype;
 result jsonb;
begin
 select * into pass from public.week_passes where fingerprint=p_hash and expires_at>clock_timestamp();
 if not found or (p_operation is null and p_sealed is not null) then return null; end if;
 if pass.binding is not null then
   perform 1 from public.channel_connections c join public.user_consents u on u.user_id=c.actor_id
   where c.id=pass.binding and c.family_id=pass.family_id and c.actor_id=pass.actor_id
    and c.channel='whatsapp' and c.activated_at is not null and c.revoked_at is null
    and 'tasks.read'=any(c.grants) and 'tasks.propose'=any(c.grants) and u.ai_data_sharing='granted'
    for share of c,u;
   if not found then return null; end if;
 end if;
 perform 1 from public.week_passes where fingerprint=p_hash and expires_at>clock_timestamp()
  and family_id=pass.family_id and actor_id=pass.actor_id
  and binding is not distinct from pass.binding and through_day=pass.through_day for share;
 if not found then return null; end if;
 result:=public.family_week(pass.family_id,pass.actor_id,
   'shop:'||p_hash||':'||p_operation::text,p_expected,p_sealed,p_legacy=>p_legacy);
 if result is null then return null; end if;
 return result || jsonb_build_object('family',pass.family_id,'through',pass.through_day,'expires',pass.expires_at);
end $$;
revoke all on function public.manage_week_pass(uuid,uuid,text,text,date,bigint,uuid),
 public.week_pass_state(text,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.manage_week_pass(uuid,uuid,text,text,date,bigint,uuid),
 public.week_pass_state(text,uuid,text,uuid,uuid) to service_role;

-- Revocation is permanent for an existing link, even when the adult later
-- grants access again. Changes to other profiles must leave passes intact.
create or replace function public.retract_week_passes()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='channel_connections' then
    delete from public.week_passes where binding=old.id;
  elsif tg_table_name='user_consents' then
    delete from public.week_passes where actor_id=old.user_id and binding is not null;
  elsif tg_table_name='family_memberships' then
    delete from public.week_passes where actor_id=old.user_id and family_id=old.family_id;
  end if;
  return null;
end $$;
revoke all on function public.retract_week_passes() from public,anon,authenticated;
drop trigger if exists retract_bound_week_passes on public.channel_connections;
create trigger retract_bound_week_passes after update on public.channel_connections
  for each row when (new.revoked_at is not null or new.activated_at is null
    or not (new.grants @> array['tasks.read','tasks.propose']::text[])
    or new.actor_id is distinct from old.actor_id or new.family_id is distinct from old.family_id
    or new.subject_digest is distinct from old.subject_digest)
  execute function public.retract_week_passes();
drop trigger if exists retract_consent_week_passes on public.user_consents;
create trigger retract_consent_week_passes after update on public.user_consents
  for each row when (new.ai_data_sharing is distinct from 'granted')
  execute function public.retract_week_passes();
drop trigger if exists retract_deleted_week_passes on public.user_consents;
create trigger retract_deleted_week_passes after delete on public.user_consents
  for each row execute function public.retract_week_passes();
drop trigger if exists retract_role_week_passes on public.family_memberships;
create trigger retract_role_week_passes after update on public.family_memberships
  for each row when (new.role not in ('owner','adult'))
  execute function public.retract_week_passes();
