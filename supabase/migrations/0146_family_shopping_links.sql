-- One short-lived shopping pass per issuing adult. Only the API sees the
-- encrypted state. A guest receives a projection of currently open products.
create table if not exists public.week_passes(
  family_id uuid not null,
  actor_id uuid not null,
  binding uuid references public.channel_connections(id) on delete cascade,
  fingerprint text unique not null check(fingerprint ~ '^[0-9a-f]{64}$'),
  through_day date not null,
  expires_at timestamptz not null,
  primary key(family_id,actor_id),
  foreign key(family_id,actor_id) references public.family_memberships(family_id,user_id) on delete cascade
);
alter table public.week_passes enable row level security;
alter table public.week_passes force row level security;
revoke all on public.week_passes from public,anon,authenticated;
grant select,insert,update,delete on public.week_passes to service_role;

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
  select binding into linked from public.wa_jobs where id=p_job and lease=p_claim;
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
 select * into pass from public.week_passes where fingerprint=p_hash and expires_at>clock_timestamp() for share;
 if not found or (p_operation is null and p_sealed is not null) then return null; end if;
 if pass.binding is not null and not exists(
   select from public.channel_connections c join public.user_consents u on u.user_id=c.actor_id
   where c.id=pass.binding and c.family_id=pass.family_id and c.actor_id=pass.actor_id
    and c.channel='whatsapp' and c.activated_at is not null and c.revoked_at is null
    and 'tasks.read'=any(c.grants) and u.ai_data_sharing='granted'
 ) then return null; end if;
 result:=public.family_week(pass.family_id,pass.actor_id,
   'shop:'||p_hash||':'||p_operation::text,p_expected,p_sealed,p_legacy=>p_legacy);
 if result is null then return null; end if;
 return result || jsonb_build_object('family',pass.family_id,'through',pass.through_day,'expires',pass.expires_at);
end $$;
revoke all on function public.manage_week_pass(uuid,uuid,text,text,date,bigint,uuid),
 public.week_pass_state(text,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.manage_week_pass(uuid,uuid,text,text,date,bigint,uuid),
 public.week_pass_state(text,uuid,text,uuid,uuid) to service_role;
