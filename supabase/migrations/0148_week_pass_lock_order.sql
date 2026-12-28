create or replace function public.week_pass_state(
 p_hash text,p_operation uuid default null,p_sealed text default null,p_expected uuid default null,p_legacy uuid default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 pass public.week_passes%rowtype;
 result jsonb;
begin
 select * into pass from public.week_passes where fingerprint=p_hash and expires_at>clock_timestamp();
 if not found or (p_operation is null and p_sealed is not null) then return null; end if;
 -- Follow family_week's writer order. A demotion holds the membership
 -- row before its trigger deletes the pass. Do not hold the pass while
 -- waiting on either membership or the per-family writer lock.
 if p_sealed is not null then
   perform pg_advisory_xact_lock(hashtextextended('week/'||pass.family_id::text,0));
 end if;
 perform 1 from public.family_memberships
  where user_id=pass.actor_id and family_id=pass.family_id and role in ('owner','adult') for share;
 if not found then return null; end if;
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

revoke all on function public.week_pass_state(text,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.week_pass_state(text,uuid,text,uuid,uuid) to service_role;
