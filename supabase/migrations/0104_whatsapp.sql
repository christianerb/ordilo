-- Hashes only for link codes and provider identifiers. The worker encrypts
-- message bodies and recipients before enqueueing. Each row moves once from
-- inbox to outbox so delivery retries never repeat command processing.
create table if not exists public.wa_links (
  code_hash text primary key,
  actor uuid not null, family uuid not null,
  foreign key(family,actor) references public.family_memberships(family_id,user_id) on delete cascade,
  expires_at timestamptz not null default now()+interval '10 minutes',
  unique(actor,family)
);
create table if not exists public.wa_jobs (
  id bigint generated always as identity primary key,
  event_key text unique not null,
  subject text not null,
  binding uuid references public.channel_connections(id) on delete cascade,
  phase text not null default 'inbox' check(phase in ('inbox','outbox','sent','dead')),
  payload text,
  received_at timestamptz not null,
  available_at timestamptz not null default now(),
  lease uuid,
  attempts int not null default 0,
  sent_digest text,
  grants text[] not null default '{}'
);
create index if not exists wa_ready on public.wa_jobs(available_at,id) where phase in ('inbox','outbox');
create index if not exists wa_sequence on public.wa_jobs(subject,id) where phase in ('inbox','outbox');
alter table public.wa_links enable row level security;
alter table public.wa_jobs enable row level security;
revoke all on public.wa_links,public.wa_jobs from public,anon,authenticated;

create or replace function public.wa_request_link(f uuid, code_digest text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if code_digest !~ '^[a-f0-9]{64}$' or not exists(select 1 from public.family_memberships
    where family_id=f and user_id=auth.uid() and role in ('adult','owner')) then return false; end if;
  insert into public.wa_links(actor,family,code_hash) values(auth.uid(),f,code_digest)
    on conflict(actor,family) do update set code_hash=excluded.code_hash,expires_at=excluded.expires_at;
  return true;
end;
$$;
revoke all on function public.wa_request_link(uuid,text) from public,anon;
grant execute on function public.wa_request_link(uuid,text) to authenticated;

create or replace function public.wa_enqueue(event_id text,sender text,received timestamptz,
  sealed text,command text,code_digest text,masked text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare c public.channel_connections; l public.wa_links; j bigint; paired uuid;
begin
  if received<now()-interval '24 hours' or received>now()+interval '2 minutes' then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(sender,57));
  select * into c from public.channel_connections where channel='whatsapp' and subject_digest=sender
    and activated_at is not null and revoked_at is null for update;
  if c.activated_at is not null and received<date_trunc('second',c.activated_at) then return false; end if;
  insert into public.wa_jobs(event_key,subject,binding,payload,received_at,grants)
    values(event_id,sender,c.id,sealed,received,coalesce(c.grants,'{}'))
    on conflict(event_key) do nothing returning id into j;
  if j is null then return false; end if;
  if command='stop' then
    update public.channel_connections set revoked_at=now(),grants='{}'
      where channel='whatsapp' and subject_digest=sender and revoked_at is null;
    update public.action_proposals set state='rejected',payload=null where connection_id=c.id and state='pending';
    update public.wa_jobs set binding=null,grants='{}' where id=j;
    update public.wa_jobs set phase='dead',payload=null,lease=null where subject=sender and id<j and phase in ('inbox','outbox');
  elsif command='pair' and c.id is null then
    delete from public.wa_links where code_hash=code_digest and expires_at>now() returning * into l;
    if found then
      paired:=public.stage_channel(l.actor,l.family,'whatsapp',sender,masked,array['tasks.read','tasks.propose']);
      update public.wa_jobs set binding=paired where id=j;
    end if;
  end if;
  return true;
end;
$$;

create or replace function public.wa_claim_job()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs;
begin
  update public.wa_jobs set phase='dead',payload=null,lease=null
    where phase in ('inbox','outbox') and (received_at<=now()-interval '24 hours' or (attempts>=4 and available_at<=now()));
  select * into j from public.wa_jobs a where a.phase in ('inbox','outbox') and a.available_at<=now()
    and not exists(select 1 from public.wa_jobs b where b.subject=a.subject and b.id<a.id and b.phase in ('inbox','outbox'))
    order by a.id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.wa_jobs set attempts=attempts+1,lease=gen_random_uuid(),available_at=now()+interval '90 seconds'
    where id=j.id returning * into j;
  return to_jsonb(j);
end;
$$;

create or replace function public.wa_authority(job bigint,claim uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('actor',c.actor_id,'family',c.family_id,'scopes',c.grants)
    from public.wa_jobs j join public.channel_connections c on c.id=j.binding
    join public.family_memberships m on m.family_id=c.family_id and m.user_id=c.actor_id
    where j.id=job and j.lease=claim and j.available_at>now() and c.channel='whatsapp'
    and c.subject_digest=j.subject and c.revoked_at is null and c.activated_at is not null
    and m.role in ('adult','owner') and c.grants=j.grants;
$$;

create or replace function public.wa_finish(job bigint,claim uuid,outcome text,content text default null)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_jobs j set lease=null,
    phase=case when outcome='retry' then j.phase else outcome end,
    payload=case when outcome='outbox' then content when outcome='retry' then j.payload end,
    sent_digest=case when outcome='sent' then content end,
    attempts=case when outcome='outbox' then 0 else j.attempts end,
    available_at=case when outcome='retry' then now() + interval '30 seconds'*j.attempts else now() end
    where id=job and lease=claim and (outcome in ('retry','dead') or (outcome='outbox' and j.phase='inbox')
      or (outcome='sent' and j.phase='outbox'));
  return found;
end;
$$;
revoke all on function public.wa_enqueue(text,text,timestamptz,text,text,text,text),
  public.wa_claim_job(), public.wa_authority(bigint,uuid),public.wa_finish(bigint,uuid,text,text) from public,anon,authenticated;
grant execute on function public.wa_enqueue(text,text,timestamptz,text,text,text,text),
  public.wa_claim_job(), public.wa_authority(bigint,uuid),public.wa_finish(bigint,uuid,text,text) to service_role;
select cron.schedule('ordilo-wa-cleanup','*/5 * * * *',$job$
  delete from public.wa_links where expires_at<=now();
  delete from public.wa_jobs where received_at<now()-interval '25 hours';
  update public.wa_jobs set phase='dead',payload=null where payload is not null and received_at<=now()-interval '24 hours';
  delete from public.channel_connections where channel='whatsapp' and activated_at is null and expires_at<=now();
$job$);
