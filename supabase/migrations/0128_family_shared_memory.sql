-- Shared encrypted family memory ("multiplayer brain") across parents in the same family,
-- keeping personal preferences/controls in per-binding wa_memory while sharing family notes,
-- details, plans, everyday routines, learned school facts, and topics in family_memory.

create table if not exists public.family_memory (
  family_id uuid primary key references public.families(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  context_revision uuid not null default gen_random_uuid(),
  sealed text check (length(sealed) between 1 and 16384),
  updated_at timestamptz not null default now()
);

alter table public.family_memory enable row level security;
alter table public.family_memory force row level security;

revoke all on public.family_memory from public, anon;
grant select, insert, update, delete on public.family_memory to authenticated, service_role;

drop policy if exists family_memory_member_select on public.family_memory;
create policy family_memory_member_select on public.family_memory
  for select to authenticated
  using (
    exists (
      select 1 from public.family_memberships fm
      where fm.family_id = family_memory.family_id
        and fm.user_id = auth.uid()
        and fm.role in ('owner', 'adult')
    )
  );

drop policy if exists family_memory_member_insert on public.family_memory;
create policy family_memory_member_insert on public.family_memory
  for insert to authenticated
  with check (
    exists (
      select 1 from public.family_memberships fm
      where fm.family_id = family_memory.family_id
        and fm.user_id = auth.uid()
        and fm.role in ('owner', 'adult')
    )
  );

drop policy if exists family_memory_member_update on public.family_memory;
create policy family_memory_member_update on public.family_memory
  for update to authenticated
  using (
    exists (
      select 1 from public.family_memberships fm
      where fm.family_id = family_memory.family_id
        and fm.user_id = auth.uid()
        and fm.role in ('owner', 'adult')
    )
  )
  with check (
    exists (
      select 1 from public.family_memberships fm
      where fm.family_id = family_memory.family_id
        and fm.user_id = auth.uid()
        and fm.role in ('owner', 'adult')
    )
  );

drop policy if exists family_memory_member_delete on public.family_memory;
create policy family_memory_member_delete on public.family_memory
  for delete to authenticated
  using (
    exists (
      select 1 from public.family_memberships fm
      where fm.family_id = family_memory.family_id
        and fm.user_id = auth.uid()
        and fm.role in ('owner', 'adult')
    )
  );

-- Extend wa_learning with family-level optimistic locking and serialization.
alter table public.wa_learning
  add column if not exists family_id uuid references public.families(id) on delete cascade;

alter table public.wa_learning
  add column if not exists expected_family uuid;

create index if not exists wa_learning_family
  on public.wa_learning(family_id) where sealed is not null;

-- A manual edit or erasure of shared family_memory invalidates stale pending learning across all parents.
create or replace function public.family_memory_invalidate_learning()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op = 'DELETE' then
    update public.wa_learning
      set sealed = null, lease = null
      where family_id = old.family_id and sealed is not null;
  else
    update public.wa_learning
      set sealed = null, lease = null
      where family_id = new.family_id and sealed is not null
        and expected_family is distinct from new.revision;
  end if;
  return null;
end;
$$;
revoke all on function public.family_memory_invalidate_learning() from public, anon, authenticated;

drop trigger if exists family_memory_invalidate_learning on public.family_memory;
create trigger family_memory_invalidate_learning
  after update of revision or delete on public.family_memory
  for each row execute function public.family_memory_invalidate_learning();

-- Read both personal wa_memory and shared family_memory atomically after checking live authority & consent.
create or replace function public.wa_memory_read(job bigint, claim uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'revision', m.revision,
    'context_revision', m.context_revision,
    'sealed', m.sealed,
    'family_revision', fm.revision,
    'family_context_revision', fm.context_revision,
    'family_sealed', fm.sealed
  )
  from public.wa_jobs j
  join public.channel_connections c on c.id = j.binding
  join public.user_consents u on u.user_id = c.actor_id and u.ai_data_sharing = 'granted'
  left join public.wa_memory m on m.binding = c.id
  left join public.family_memory fm on fm.family_id = c.family_id
  where j.id = job and j.phase in ('inbox', 'outbox') and 'tasks.read' = any(j.grants)
    and public.wa_authority(job, claim) is not null;
$$;

-- Replace 5-arg wa_memory_save with 8-arg version (last 3 default so legacy callers stay compatible).
drop function if exists public.wa_memory_save(bigint, uuid, uuid, text, text);

create or replace function public.wa_memory_save(
  job bigint,
  claim uuid,
  expected uuid,
  sealed_value text,
  content text,
  expected_family uuid default null,
  family_sealed text default null,
  update_family boolean default false
)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  b uuid;
  fam uuid;
  snapshot jsonb;
  next_rev uuid := gen_random_uuid();
  next_ctx uuid := gen_random_uuid();
  next_fam_rev uuid := gen_random_uuid();
  next_fam_ctx uuid := gen_random_uuid();
begin
  -- Serialize writes per connection and per family; keep consent/membership revocation ordered.
  select c.id, c.family_id into b, fam
  from public.wa_jobs j
  join public.channel_connections c on c.id = j.binding
  join public.user_consents u on u.user_id = c.actor_id
  join public.family_memberships f on f.user_id = c.actor_id and f.family_id = c.family_id
  where j.id = job and j.lease = claim and j.phase = 'inbox'
  for update of j, c for share of u, f;

  if not found or content is null then return false; end if;

  if update_family then
    perform 1 from public.families where id = fam for update;
  end if;

  snapshot := public.wa_memory_read(job, claim);
  if snapshot is null or (snapshot->>'revision')::uuid is distinct from expected then return false; end if;
  if update_family and (snapshot->>'family_revision')::uuid is distinct from expected_family then return false; end if;

  if sealed_value is null then
    delete from public.wa_memory where binding = b;
  else
    insert into public.wa_memory(binding, revision, context_revision, sealed)
      values(b, next_rev, next_ctx, sealed_value)
      on conflict(binding) do update
        set sealed = excluded.sealed, revision = excluded.revision, context_revision = excluded.context_revision;
  end if;

  if update_family then
    if family_sealed is null then
      delete from public.family_memory where family_id = fam;
    else
      insert into public.family_memory(family_id, revision, context_revision, sealed, updated_at)
        values(fam, next_fam_rev, next_fam_ctx, family_sealed, now())
        on conflict(family_id) do update
          set sealed = excluded.sealed, revision = excluded.revision,
              context_revision = excluded.context_revision, updated_at = now();
    end if;
  end if;

  if not public.wa_finish(job, claim, 'outbox', content) then raise exception 'Lost claim'; end if;
  return true;
end;
$$;

-- Replace 7-arg wa_stage_learning with 9-arg version supporting shared family_memory.
drop function if exists public.wa_stage_learning(bigint, uuid, uuid, text, boolean, text, text);

create or replace function public.wa_stage_learning(
  job bigint,
  claim uuid,
  expected_revision uuid,
  cipher text,
  voice boolean,
  prior text default null,
  initial_memory text default null,
  expected_family uuid default null,
  initial_family_memory text default null
)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  b uuid;
  fam uuid;
  rev uuid;
  fam_rev uuid;
begin
  if cipher is null or public.wa_memory_read(job, claim) is null then return false; end if;
  select j.binding, c.family_id into b, fam
  from public.wa_jobs j
  join public.channel_connections c on c.id = j.binding
  where j.id = job and j.phase = 'inbox' and j.reserved and j.lease = claim
    and j.received_at > now() - interval '10 minutes';
  if not found or b is null or fam is null then return false; end if;

  if expected_revision is null then
    if initial_memory is null then return false; end if;
    insert into public.wa_memory(binding, sealed) values(b, initial_memory)
      on conflict(binding) do nothing
      returning revision into rev;
    if rev is null then return false; end if;
  else
    select m.revision into rev from public.wa_memory m
      where m.binding = b and m.revision = expected_revision for update;
    if not found then return false; end if;
  end if;

  if expected_family is null and initial_family_memory is not null then
    insert into public.family_memory(family_id, sealed, updated_at) values(fam, initial_family_memory, now())
      on conflict(family_id) do nothing
      returning revision into fam_rev;
    if fam_rev is null then
      select fm.revision into fam_rev from public.family_memory fm where fm.family_id = fam for update;
    end if;
  elsif expected_family is not null then
    select fm.revision into fam_rev from public.family_memory fm
      where fm.family_id = fam and fm.revision = expected_family for update;
    if not found then return false; end if;
  end if;

  if prior is not null and not exists(
    select from public.wa_jobs s join public.wa_jobs j on j.id = job
    where s.binding = b and s.event_key = prior and s.phase = 'sent'
      and s.available_at > now() - interval '10 minutes' and s.available_at <= j.received_at
      and public.wa_agent_context(job, claim)->>'source' = prior
  ) then return false; end if;

  insert into public.wa_learning(job_id, binding, family_id, expected, expected_family, sealed, awaiting)
    values(job, b, fam, rev, fam_rev, cipher, voice)
    on conflict(job_id) do nothing;
  return found;
end;
$$;

-- Serialize claimed learning per family so concurrent turns from both parents never race.
create or replace function public.wa_claim_learning()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare work public.wa_learning; token uuid := gen_random_uuid(); snapshot jsonb;
begin
  update public.wa_learning set sealed = null, lease = null where sealed is not null and
    (expires <= now() or (attempts >= 3 and due <= now())
      or exists(select from public.wa_jobs j where j.id = job_id and j.phase = 'dead'));

  select q.* into work from public.wa_learning q join public.wa_jobs j on j.id = q.job_id
    where q.sealed is not null and not q.awaiting and q.due <= now() and q.attempts < 3
      and j.phase = 'sent' and j.sent_digest is not null
      and not exists(
        select from public.wa_learning earlier
        where (earlier.binding = q.binding or (q.family_id is not null and earlier.family_id = q.family_id))
          and earlier.job_id < q.job_id and earlier.sealed is not null and not earlier.awaiting
      )
    order by q.job_id limit 1 for update of q skip locked;
  if not found then return null; end if;

  select jsonb_build_object(
    'id', j.id, 'event', j.event_key, 'binding', c.id, 'actor', c.actor_id,
    'family', c.family_id, 'scopes', c.grants,
    'memory', m.sealed, 'revision', m.revision,
    'family_memory', fm.sealed, 'family_revision', fm.revision,
    'input', work.sealed, 'claim', token, 'received', j.received_at
  )
  into snapshot
  from public.wa_jobs j
  join public.channel_connections c on c.id = j.binding
  join public.wa_memory m on m.binding = c.id and m.revision = work.expected
  left join public.family_memory fm on fm.family_id = c.family_id
  join public.user_consents u on u.user_id = c.actor_id and u.ai_data_sharing = 'granted'
  join public.family_memberships f on f.user_id = c.actor_id and f.family_id = c.family_id
  where j.id = work.job_id and c.id = work.binding and c.channel = 'whatsapp' and j.subject = c.subject_digest
    and c.revoked_at is null and c.activated_at is not null and f.role in ('owner', 'adult')
    and j.grants = c.grants and 'tasks.read' = any(c.grants)
    and (work.expected_family is null or fm.revision = work.expected_family);

  if snapshot is null then
    update public.wa_learning set sealed = null where job_id = work.job_id;
    return null;
  end if;

  update public.wa_learning set attempts = attempts + 1, lease = token, due = now() + interval '45 seconds'
    where job_id = work.job_id;
  return snapshot;
end;
$$;

drop function if exists public.wa_check_learning(bigint, uuid, uuid);

create or replace function public.wa_check_learning(
  job bigint,
  claim uuid,
  expected_revision uuid,
  expected_family uuid default null
)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(
    select from public.wa_learning q
    join public.wa_jobs j on j.id = q.job_id
    join public.channel_connections c on c.id = q.binding and c.id = j.binding
    join public.wa_memory m on m.binding = c.id and m.revision = q.expected
    left join public.family_memory fm on fm.family_id = c.family_id
    join public.user_consents u on u.user_id = c.actor_id and u.ai_data_sharing = 'granted'
    join public.family_memberships f on f.user_id = c.actor_id and f.family_id = c.family_id
    where q.job_id = job and q.lease = claim and q.expected = expected_revision and q.sealed is not null
      and not q.awaiting and q.expires > now() and q.due > now() and j.phase = 'sent' and j.sent_digest is not null
      and c.channel = 'whatsapp' and j.subject = c.subject_digest and c.revoked_at is null
      and c.activated_at is not null and f.role in ('owner', 'adult')
      and j.grants = c.grants and 'tasks.read' = any(c.grants)
      and (expected_family is null or (q.expected_family = expected_family and fm.revision = expected_family))
  );
$$;

drop function if exists public.wa_complete_learning(bigint, uuid, text);

create or replace function public.wa_complete_learning(
  job bigint,
  claim uuid,
  cipher text,
  family_cipher text default null
)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  b uuid;
  fam uuid;
  rev uuid;
  fam_rev uuid;
  next_rev uuid := gen_random_uuid();
  next_fam_rev uuid := gen_random_uuid();
begin
  select m.binding, c.family_id, m.revision into b, fam, rev
  from public.wa_jobs j
  join public.channel_connections c on c.id = j.binding
  join public.wa_memory m on m.binding = c.id
  join public.user_consents u on u.user_id = c.actor_id and u.ai_data_sharing = 'granted'
  join public.family_memberships f on f.user_id = c.actor_id and f.family_id = c.family_id
  where j.id = job and j.phase = 'sent' and j.sent_digest is not null and c.channel = 'whatsapp' and j.subject = c.subject_digest
    and c.revoked_at is null and c.activated_at is not null and f.role in ('owner', 'adult')
    and j.grants = c.grants and 'tasks.read' = any(c.grants)
  for share of c, u, f for update of m;
  if not found then return false; end if;

  if family_cipher is not null then
    perform 1 from public.families where id = fam for update;
    select fm.revision into fam_rev from public.family_memory fm where fm.family_id = fam for update;
  end if;

  perform 1 from public.wa_learning q
  where q.job_id = job and q.binding = b and q.expected = rev
    and (q.expected_family is null or q.expected_family = fam_rev)
    and q.lease = claim and q.due > now() and q.expires > now() and q.sealed is not null
  for update;
  if not found then return false; end if;

  if (cipher is not null or family_cipher is not null)
     and exists(select from public.wa_jobs where binding = b and phase in ('inbox', 'outbox')) then
    return false;
  end if;

  update public.wa_learning set sealed = null, lease = null where job_id = job;

  if family_cipher is not null then
    -- Advance pending sibling family learning jobs on automatic writes without resetting context_revision.
    if fam_rev is not null then
      update public.wa_learning
        set expected_family = next_fam_rev, lease = null, due = now()
        where family_id = fam and expected_family = fam_rev and sealed is not null;
      update public.family_memory
        set sealed = family_cipher, revision = next_fam_rev, updated_at = now()
        where family_id = fam;
    else
      insert into public.family_memory(family_id, revision, sealed, updated_at)
        values(fam, next_fam_rev, family_cipher, now())
        on conflict(family_id) do update
          set sealed = excluded.sealed, revision = excluded.revision, updated_at = now();
      update public.wa_learning
        set expected_family = next_fam_rev, lease = null, due = now()
        where family_id = fam and expected_family is null and sealed is not null;
    end if;
  end if;

  if cipher is not null then
    update public.wa_learning
      set expected = next_rev, lease = null, due = now()
      where binding = b and expected = rev and sealed is not null;
    update public.wa_memory set sealed = cipher, revision = next_rev where binding = b;
  end if;

  return true;
end;
$$;

revoke all on function public.wa_memory_save(bigint, uuid, uuid, text, text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.wa_memory_save(bigint, uuid, uuid, text, text, uuid, text, boolean) to service_role;

revoke all on function public.wa_stage_learning(bigint, uuid, uuid, text, boolean, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.wa_stage_learning(bigint, uuid, uuid, text, boolean, text, text, uuid, text) to service_role;

revoke all on function public.wa_check_learning(bigint, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.wa_check_learning(bigint, uuid, uuid, uuid) to service_role;

revoke all on function public.wa_complete_learning(bigint, uuid, text, text) from public, anon, authenticated;
grant execute on function public.wa_complete_learning(bigint, uuid, text, text) to service_role;
