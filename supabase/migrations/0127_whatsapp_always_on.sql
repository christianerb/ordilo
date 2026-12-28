-- Decouple automatic learning revisions from user-visible conversation context
-- and lazily initialize encrypted memory on the first learnable message.
alter table public.wa_memory
  add column if not exists context_revision uuid default null;

create or replace function public.wa_memory_read(job bigint,claim uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'revision', m.revision,
    'context_revision', m.context_revision,
    'sealed', m.sealed
  )
  from public.wa_jobs j join public.channel_connections c on c.id=j.binding
  join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
  left join public.wa_memory m on m.binding=c.id
  where j.id=job and j.phase in ('inbox','outbox') and 'tasks.read'=any(j.grants)
    and public.wa_authority(job,claim) is not null;
$$;

create or replace function public.wa_memory_save(job bigint,claim uuid,expected uuid,sealed_value text,content text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare b uuid; snapshot jsonb; next_rev uuid:=gen_random_uuid(); next_ctx uuid:=gen_random_uuid();
begin
  -- Serialize even the first write and keep revocation ordered with this edit.
  select c.id into b from public.wa_jobs j join public.channel_connections c on c.id=j.binding
    join public.user_consents u on u.user_id=c.actor_id
    join public.family_memberships f on f.user_id=c.actor_id and f.family_id=c.family_id
    where j.id=job and j.lease=claim and j.phase='inbox'
    for update of j,c for share of u,f;
  if not found or content is null then return false; end if;
  snapshot:=public.wa_memory_read(job,claim);
  if snapshot is null or (snapshot->>'revision')::uuid is distinct from expected then return false; end if;
  if sealed_value is null then
    delete from public.wa_memory where binding=b;
  else
    insert into public.wa_memory(binding,revision,context_revision,sealed) values(b,next_rev,next_ctx,sealed_value)
      on conflict(binding) do update set sealed=excluded.sealed,revision=excluded.revision,context_revision=excluded.context_revision;
  end if;
  if not public.wa_finish(job,claim,'outbox',content) then raise exception 'Lost claim'; end if;
  return true;
end;
$$;

-- Replace the 6-argument overload cleanly so callers with 5-7 args are unambiguous.
drop function if exists public.wa_stage_learning(bigint,uuid,uuid,text,boolean,text);

create or replace function public.wa_stage_learning(
  job bigint,
  claim uuid,
  expected_revision uuid,
  cipher text,
  voice boolean,
  prior text default null,
  initial_memory text default null
)
returns boolean language plpgsql security invoker set search_path='' as $$
declare b uuid; rev uuid;
begin
  if cipher is null or public.wa_memory_read(job,claim) is null then return false; end if;
  select j.binding into b from public.wa_jobs j
    where j.id=job and j.phase='inbox' and j.reserved and j.lease=claim
      and j.received_at>now()-interval '10 minutes';
  if not found or b is null then return false; end if;
  if expected_revision is null then
    if initial_memory is null then return false; end if;
    insert into public.wa_memory(binding,sealed) values(b,initial_memory)
      on conflict(binding) do nothing
      returning revision into rev;
    if rev is null then return false; end if;
  else
    select m.revision into rev from public.wa_memory m
      where m.binding=b and m.revision=expected_revision for update;
    if not found then return false; end if;
  end if;
  if prior is not null and not exists(
    select from public.wa_jobs s join public.wa_jobs j on j.id=job
    where s.binding=b and s.event_key=prior and s.phase='sent'
      and s.available_at>now()-interval '10 minutes' and s.available_at<=j.received_at
      and public.wa_agent_context(job,claim)->>'source'=prior
  ) then return false; end if;
  insert into public.wa_learning(job_id,binding,expected,sealed,awaiting) values(job,b,rev,cipher,voice)
    on conflict(job_id) do nothing;
  return found;
end;
$$;

create or replace function public.wa_complete_learning(job bigint,claim uuid,cipher text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare b uuid; rev uuid; next_rev uuid:=gen_random_uuid();
begin
  select m.binding,m.revision into b,rev from public.wa_jobs j join public.channel_connections c on c.id=j.binding
    join public.wa_memory m on m.binding=c.id
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    join public.family_memberships f on f.user_id=c.actor_id and f.family_id=c.family_id
    where j.id=job and j.phase='sent' and j.sent_digest is not null and c.channel='whatsapp' and j.subject=c.subject_digest
      and c.revoked_at is null and c.activated_at is not null and f.role in ('owner','adult')
      and j.grants=c.grants and 'tasks.read'=any(c.grants)
    for share of c,u,f for update of m;
  if not found then return false; end if;
  perform 1 from public.wa_learning where job_id=job and binding=b and expected=rev
    and lease=claim and due>now() and expires>now() and sealed is not null for update;
  if not found then return false; end if;
  if cipher is not null and exists(select from public.wa_jobs where binding=b and phase in ('inbox','outbox')) then
    return false;
  end if;
  update public.wa_learning set sealed=null,lease=null where job_id=job;
  if cipher is not null then
    -- Advance pending observations on automatic writes without invalidating the
    -- active conversation window (context_revision stays untouched).
    update public.wa_learning set expected=next_rev,lease=null,due=now() where binding=b and expected=rev and sealed is not null;
    update public.wa_memory set sealed=cipher,revision=next_rev where binding=b;
  end if;
  return true;
end;
$$;

revoke all on function public.wa_stage_learning(bigint,uuid,uuid,text,boolean,text,text)
  from public,anon,authenticated;
grant execute on function public.wa_stage_learning(bigint,uuid,uuid,text,boolean,text,text)
  to service_role;
