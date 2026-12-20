-- A delivered turn has up to one learning lease to publish its changes before
-- the next inbox read. Never hold delivery, other families or unconfirmed voice.
create or replace function public.wa_claim_job()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs;
begin
  update public.wa_jobs set phase='dead',payload=null,lease=null
    where phase in ('inbox','outbox') and (received_at<=now()-interval '24 hours' or (attempts>=4 and available_at<=now()));
  update public.wa_jobs a set phase='dead',payload=null,lease=null from public.wa_jobs p
    where p.id=a.research_parent and p.phase='dead' and a.phase in ('inbox','outbox');
  select * into j from public.wa_jobs a where a.phase in ('inbox','outbox') and a.available_at<=now()
    and (a.research_parent is null or exists(select from public.wa_jobs p where p.id=a.research_parent and p.phase='sent'))
    and not exists(select 1 from public.wa_jobs b where b.subject=a.subject and b.research_parent is null
      and (coalesce(b.batch_id,b.id),b.id)<(coalesce(a.batch_id,a.id),a.id) and b.phase in ('inbox','outbox'))
    and not (a.phase='inbox' and exists(
      select from public.wa_learning q join public.wa_jobs prior on prior.id=q.job_id
      where (q.binding=a.binding or q.family_id=(select c.family_id from public.channel_connections c where c.id=a.binding))
        -- Only the head can run. A deferred failure must not block chat via its successors.
        and not exists (
          select from public.wa_learning earlier
          where (earlier.binding=q.binding or earlier.family_id=q.family_id)
            and earlier.job_id<q.job_id and earlier.sealed is not null and not earlier.awaiting
        )
        and (q.attempts=0 or q.lease is not null or q.due<=now())
        and q.job_id<a.id and q.sealed is not null and not q.awaiting
        and q.expires>now() and prior.phase='sent' and prior.sent_digest is not null
        and prior.available_at>now()-interval '45 seconds'
    ))
    order by a.research_parent is not null,a.id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.wa_jobs set attempts=attempts+1,lease=gen_random_uuid(),available_at=now()+interval '90 seconds'
    where id=j.id returning * into j;
  return to_jsonb(j);
end;
$$;
revoke all on function public.wa_claim_job() from public,anon,authenticated;
grant execute on function public.wa_claim_job() to service_role;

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
  else
    -- A no-op still has an expected family revision. Without this read the
    -- lease never closes and later corrections wait behind a skipped turn.
    select fm.revision into fam_rev from public.family_memory fm where fm.family_id = fam for share;
  end if;

  perform 1 from public.wa_learning q
  where q.job_id = job and q.binding = b and q.expected = rev
    and (q.expected_family is null or q.expected_family = fam_rev)
    and q.lease = claim and q.due > now() and q.expires > now() and q.sealed is not null
  for update;
  if not found then return false; end if;

  -- A queued inbox has no snapshot yet. Protect leased reads and unpublished replies.
  if (cipher is not null or family_cipher is not null)
     and exists(select from public.wa_jobs j join public.channel_connections c on c.id=j.binding
       where (j.binding=b or (family_cipher is not null and c.family_id=fam))
         and (j.phase='outbox' or (j.phase='inbox' and j.lease is not null))) then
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

revoke all on function public.wa_complete_learning(bigint, uuid, text, text) from public, anon, authenticated;
grant execute on function public.wa_complete_learning(bigint, uuid, text, text) to service_role;

-- Release a failed attempt without discarding its input or shortening retry backoff.
create or replace function public.wa_defer_learning(job bigint, claim uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_learning set lease=null
    where job_id=job and lease=claim and sealed is not null;
  return found;
end;
$$;
revoke all on function public.wa_defer_learning(bigint,uuid) from public,anon,authenticated;
grant execute on function public.wa_defer_learning(bigint,uuid) to service_role;

create or replace function public.wa_learning_pending(connection_id uuid, family uuid, before_job bigint)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(
      select from public.wa_learning q join public.wa_jobs prior on prior.id=q.job_id
      where (q.binding=connection_id or q.family_id=family) and (before_job is null or q.job_id<before_job)
        and q.sealed is not null and not q.awaiting and q.expires>now()
        and prior.phase='sent' and prior.sent_digest is not null
    );
$$;
revoke all on function public.wa_learning_pending(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.wa_learning_pending(uuid,uuid,bigint) to service_role;

-- After a timeout or deferral a read can proceed, but cannot claim the old plan is current.
create or replace function public.wa_memory_read(job bigint, claim uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'revision', m.revision,
    'context_revision', m.context_revision,
    'sealed', m.sealed,
    'family_revision', fm.revision,
    'family_context_revision', fm.context_revision,
    'family_sealed', fm.sealed,
    'learning_pending', public.wa_learning_pending(c.id,c.family_id,j.id)
  )
  from public.wa_jobs j
  join public.channel_connections c on c.id = j.binding
  join public.user_consents u on u.user_id = c.actor_id and u.ai_data_sharing = 'granted'
  left join public.wa_memory m on m.binding = c.id
  left join public.family_memory fm on fm.family_id = c.family_id
  where j.id = job and j.phase in ('inbox', 'outbox') and 'tasks.read' = any(j.grants)
    and public.wa_authority(job, claim) is not null;
$$;
revoke all on function public.wa_memory_read(bigint,uuid) from public,anon,authenticated;
grant execute on function public.wa_memory_read(bigint,uuid) to service_role;

-- Retry proactive briefings on the next scheduler tick instead of announcing a stale trip.
create or replace function public.wa_proactive_eligible(p_limit int default 25)
returns table (
  binding uuid,
  actor_id uuid,
  family_id uuid,
  subject_digest text,
  grants text[],
  sealed_recipient text,
  morning_enabled boolean,
  morning_time text,
  weekly_enabled boolean,
  weekly_day smallint,
  weekly_time text,
  nudges_enabled boolean,
  quiet_start text,
  quiet_end text,
  timezone text,
  last_inbound_at timestamptz,
  last_morning_day date,
  last_weekly_day date,
  last_nudge_day date,
  personal_sealed text,
  family_sealed text
)
language sql stable security invoker set search_path='' as $$
  select
    s.binding,
    c.actor_id,
    c.family_id,
    c.subject_digest,
    c.grants,
    s.sealed_recipient,
    s.morning_enabled,
    s.morning_time,
    s.weekly_enabled,
    s.weekly_day,
    s.weekly_time,
    s.nudges_enabled,
    s.quiet_start,
    s.quiet_end,
    s.timezone,
    s.last_inbound_at,
    s.last_morning_day,
    s.last_weekly_day,
    s.last_nudge_day,
    m.sealed as personal_sealed,
    fm.sealed as family_sealed
  from public.wa_proactive_schedules s
  join public.channel_connections c on c.id = s.binding
  join public.user_consents u on u.user_id = c.actor_id and u.ai_data_sharing = 'granted'
  join public.family_memberships mem on mem.user_id = c.actor_id and mem.family_id = c.family_id
  left join public.wa_memory m on m.binding = c.id
  left join public.family_memory fm on fm.family_id = c.family_id
  where c.channel = 'whatsapp'
    and c.revoked_at is null
    and c.activated_at is not null
    and mem.role in ('owner', 'adult')
    and 'tasks.read' = any(c.grants)
    and (s.morning_enabled or s.weekly_enabled or s.nudges_enabled)
    and not public.wa_learning_pending(c.id,c.family_id,null)
  order by s.updated_at asc
  limit greatest(1, least(coalesce(p_limit, 25), 100));
$$;

revoke all on function public.wa_proactive_eligible(int) from public, anon, authenticated;
grant execute on function public.wa_proactive_eligible(int) to service_role;
