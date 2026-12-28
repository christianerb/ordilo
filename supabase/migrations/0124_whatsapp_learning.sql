-- Optional encrypted work attached to a signed event. Only sent events may run.
create table if not exists public.wa_learning (
  job_id bigint primary key references public.wa_jobs(id) on delete cascade,
  binding uuid not null references public.wa_memory(binding) on delete cascade,
  awaiting boolean not null default false,
  expected uuid not null,
  sealed text check (length(sealed) between 1 and 16384),
  due timestamptz not null default now(),
  expires timestamptz not null default now()+interval '10 minutes',
  lease uuid,
  attempts int not null default 0 check (attempts between 0 and 3)
);
create index if not exists wa_learning_due on public.wa_learning(due) where sealed is not null;
create index if not exists wa_learning_binding on public.wa_learning(binding);
alter table public.wa_learning enable row level security;
alter table public.wa_learning force row level security;
revoke all on public.wa_learning from public,anon,authenticated;
grant select,insert,update,delete on public.wa_learning to service_role;

-- A manual edit, especially erasure, invalidates all older pending work.
create or replace function public.wa_invalidate_learning()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_learning set sealed=null,lease=null where binding=new.binding and sealed is not null
    and expected<>new.revision;
  return null;
end;
$$;
revoke all on function public.wa_invalidate_learning() from public,anon,authenticated;
drop trigger if exists wa_invalidate_learning on public.wa_memory;
create trigger wa_invalidate_learning after update of revision on public.wa_memory
  for each row execute function public.wa_invalidate_learning();

create or replace function public.wa_stage_learning(job bigint,claim uuid,expected_revision uuid,cipher text,voice boolean,prior text default null)
returns boolean language plpgsql security invoker set search_path='' as $$
declare b uuid;
begin
  select m.binding into b from public.wa_jobs j join public.wa_memory m on m.binding=j.binding
    where j.id=job and j.phase='inbox' and j.reserved and j.lease=claim and m.revision=expected_revision
      and j.received_at>now()-interval '10 minutes' for update of m;
  if not found or cipher is null or public.wa_memory_read(job,claim) is null then return false; end if;
  if prior is not null and not exists(
    select from public.wa_jobs s join public.wa_jobs j on j.id=job
    where s.binding=b and s.event_key=prior and s.phase='sent'
      and s.available_at>now()-interval '10 minutes' and s.available_at<=j.received_at
      and public.wa_agent_context(job,claim)->>'source'=prior
  ) then return false; end if;
  insert into public.wa_learning(job_id,binding,expected,sealed,awaiting) values(job,b,expected_revision,cipher,voice)
    on conflict(job_id) do nothing;
  return found;
end;
$$;

create or replace function public.wa_claim_learning()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare work public.wa_learning; token uuid:=gen_random_uuid(); snapshot jsonb;
begin
  update public.wa_learning set sealed=null,lease=null where sealed is not null and
    (expires<=now() or (attempts>=3 and due<=now())
      or exists(select from public.wa_jobs j where j.id=job_id and j.phase='dead'));
  select q.* into work from public.wa_learning q join public.wa_jobs j on j.id=q.job_id
    where q.sealed is not null and not q.awaiting and q.due<=now() and q.attempts<3 and j.phase='sent' and j.sent_digest is not null
      and not exists(select from public.wa_learning earlier where earlier.binding=q.binding
        and earlier.job_id<q.job_id and earlier.sealed is not null and not earlier.awaiting)
    order by q.job_id limit 1 for update of q skip locked;
  if not found then return null; end if;
  select jsonb_build_object('id',j.id,'event',j.event_key,'binding',c.id,'actor',c.actor_id,
    'family',c.family_id,'scopes',c.grants,'memory',m.sealed,'revision',m.revision,
    'input',work.sealed,'claim',token,'received',j.received_at)
    into snapshot from public.wa_jobs j join public.channel_connections c on c.id=j.binding
    join public.wa_memory m on m.binding=c.id and m.revision=work.expected
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    join public.family_memberships f on f.user_id=c.actor_id and f.family_id=c.family_id
    where j.id=work.job_id and c.id=work.binding and c.channel='whatsapp' and j.subject=c.subject_digest
      and c.revoked_at is null and c.activated_at is not null and f.role in ('owner','adult')
      and j.grants=c.grants and 'tasks.read'=any(c.grants);
  if snapshot is null then
    update public.wa_learning set sealed=null where job_id=work.job_id;
    return null;
  end if;
  update public.wa_learning set attempts=attempts+1,lease=token,due=now()+interval '45 seconds'
    where job_id=work.job_id;
  return snapshot;
end;
$$;

create or replace function public.wa_check_learning(job bigint,claim uuid,expected_revision uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(
    select from public.wa_learning q join public.wa_jobs j on j.id=q.job_id
    join public.channel_connections c on c.id=q.binding and c.id=j.binding
    join public.wa_memory m on m.binding=c.id and m.revision=q.expected
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    join public.family_memberships f on f.user_id=c.actor_id and f.family_id=c.family_id
    where q.job_id=job and q.lease=claim and q.expected=expected_revision and q.sealed is not null
      and not q.awaiting and q.expires>now() and q.due>now() and j.phase='sent' and j.sent_digest is not null
      and c.channel='whatsapp' and j.subject=c.subject_digest and c.revoked_at is null
      and c.activated_at is not null and f.role in ('owner','adult')
      and j.grants=c.grants and 'tasks.read'=any(c.grants)
  );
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
    -- Advance pending observations only on an automatic write, never on a user edit.
    -- A late transcript confirmation can overlap an already claimed job.
    -- Invalidate its lease so it must read the new ciphertext before retrying.
    update public.wa_learning set expected=next_rev,lease=null,due=now() where binding=b and expected=rev and sealed is not null;
    update public.wa_memory set sealed=cipher,revision=next_rev where binding=b;
  end if;
  return true;
end;
$$;

create or replace function public.wa_confirm_learning(job bigint,claim uuid,original text,reply_to text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if public.wa_memory_read(job,claim) is null then return false; end if;
  update public.wa_learning q set awaiting=false
    from public.wa_jobs j, public.wa_jobs s, public.wa_memory m
    where j.id=job and j.phase='inbox' and j.lease=claim and j.binding=q.binding
      and s.id=q.job_id and s.phase='sent' and s.binding=j.binding and s.subject=j.subject
      and s.grants=j.grants and s.event_key=original and s.sent_digest=reply_to
      and m.binding=q.binding and m.revision=q.expected
      and q.awaiting and q.expires>now() and q.sealed is not null;
  return found;
end;
$$;

revoke all on function public.wa_stage_learning(bigint,uuid,uuid,text,boolean,text),public.wa_confirm_learning(bigint,uuid,text,text),public.wa_claim_learning(),
 public.wa_check_learning(bigint,uuid,uuid),public.wa_complete_learning(bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.wa_stage_learning(bigint,uuid,uuid,text,boolean,text),public.wa_confirm_learning(bigint,uuid,text,text),public.wa_claim_learning(),
 public.wa_check_learning(bigint,uuid,uuid),public.wa_complete_learning(bigint,uuid,text) to service_role;

select cron.schedule('ordilo-wa-learning','30 seconds',$job$
  delete from public.wa_learning where expires<=now() or sealed is null;
  select public.invoke_scheduled_endpoint('/api/whatsapp/recovery','POST')
  where exists(select from public.wa_learning q join public.wa_jobs j on j.id=q.job_id
    where q.sealed is not null and not q.awaiting and q.due<=now() and j.phase='sent' and j.sent_digest is not null);
$job$);
