-- The planner and its operation log are service-only. Publish a different,
-- content-free table so active clients can invalidate their own family view.
create table if not exists public.week_state (
  family_id uuid primary key references public.families(id) on delete cascade,
  revision uuid not null,
  sealed text not null check(length(sealed) between 1 and 2097152)
);
create table if not exists public.week_operations (
  family_id uuid not null references public.families(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  operation text not null check(length(operation) between 1 and 128),
  created_at timestamptz not null default now(),
  primary key(family_id, actor_id, operation)
);
create index if not exists week_operations_by_age on public.week_operations(family_id,created_at);
create table if not exists public.week_versions (
  family_id uuid primary key references public.families(id) on delete cascade,
  revision uuid not null
);
alter table public.week_state enable row level security;
alter table public.week_state force row level security;
alter table public.week_operations enable row level security;
alter table public.week_operations force row level security;
alter table public.week_versions enable row level security;
alter table public.week_versions force row level security;
revoke all on public.week_state,public.week_operations,public.week_versions from public,anon,authenticated;
grant select,insert,update,delete on public.week_state,public.week_operations,public.week_versions to service_role;
grant select on public.week_versions to authenticated;
drop policy if exists week_signal on public.week_versions;
create policy week_signal on public.week_versions for select to authenticated using (
  exists(select from public.family_memberships m where m.user_id=auth.uid()
    and m.family_id=week_versions.family_id and m.role in ('owner','adult'))
);
do $$ begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables)
    and not exists(select from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='week_versions') then
    alter publication supabase_realtime add table public.week_versions;
  end if;
end $$;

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
