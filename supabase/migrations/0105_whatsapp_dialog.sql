alter table public.wa_jobs add column if not exists batch_id bigint;
alter table public.wa_jobs add column if not exists proposal_id uuid references public.action_proposals on delete cascade;
alter table public.wa_jobs add column if not exists reserved boolean not null default false;
alter table public.wa_jobs add column if not exists followup text;
create index if not exists wa_previous on public.wa_jobs(binding,id desc);

-- One model attempt per event, including after a lost lease.
create or replace function public.wa_reserve(job bigint,claim uuid,budget int,reply_to text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a jsonb; j public.wa_jobs; previous public.wa_jobs; last_job bigint; candidates bigint[];
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox' for update;
  a:=public.wa_authority(job,claim);
  if a is null or j.reserved or j.id is null then return null; end if;
  insert into public.chat_usage(family_id,usage_date,message_count)
    values((a->>'family')::uuid,(now() at time zone 'UTC')::date,1)
    on conflict(family_id,usage_date) do update set message_count=public.chat_usage.message_count+1
      where public.chat_usage.message_count<budget;
  if not found then return '{"limited":true}'; end if;
  update public.wa_jobs set reserved=true where id=job;
  -- Prefer an explicit reply. Without one only infer a single question
  -- from the last inbound event, including any of its split siblings.
  select max(id) into last_job from public.wa_jobs
    where binding=j.binding and id<job and batch_id is null;
  select array_agg(id) into candidates from public.wa_jobs
    where binding=j.binding and subject=j.subject and grants=j.grants and phase='sent'
      and received_at>now()-interval '10 minutes' and followup is not null
      and case when reply_to is null then coalesce(batch_id,id)=last_job else sent_digest=reply_to end;
  if cardinality(candidates)=1 then
    select * into previous from public.wa_jobs where id=candidates[1];
    update public.wa_jobs set followup=null where id=previous.id;
    return jsonb_build_object('context',previous.followup,'source',previous.event_key);
  end if;
  return '{}';
end;
$$;

create or replace function public.wa_clarify(job bigint,claim uuid,sealed text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_jobs set followup=sealed where id=job and lease=claim and phase='inbox'
    and reserved and public.wa_authority(job,claim) is not null;
  return found;
end;
$$;
select cron.schedule('ordilo-wa-context','* * * * *',$job$
  update public.wa_jobs set followup=null where followup is not null and received_at<=now()-interval '10 minutes';
$job$);

-- Check the displayed target while holding the same lock used for the proposal.
create or replace function public.wa_prepare(job bigint,claim uuid,command jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs; p public.action_proposals; t public.tasks; r jsonb;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox' for update;
  if not found or public.wa_authority(job,claim) is null then return null; end if;
  if j.proposal_id is null then
    if not j.reserved or command->>'action' not in ('tasks.create','tasks.complete','tasks.update') then return null; end if;
    r:=public.channel_tasks(j.binding,'whatsapp',j.subject,command->>'action',command);
    if r->>'state' is distinct from 'pending' then return null; end if;
    j.proposal_id:=split_part(r->>'proposalId',':',2)::uuid;
    update public.wa_jobs set proposal_id=j.proposal_id,followup=null where id=job;
  end if;
  select * into p from public.action_proposals where id=j.proposal_id and connection_id=j.binding
    and state='pending' and expires_at>now() for share;
  if not found then return null; end if;
  if p.target_id is not null then
    select * into t from public.tasks where id=p.target_id and family_id=p.family_id and confirmed
      and status='open' and action_version=p.expected_version for share;
    if not found then return null; end if;
  end if;
  return jsonb_build_object('action',p.action,'values',p.payload,'title',t.title,'due',t.due_date,'expires',p.expires_at);
end;
$$;

-- No caller-supplied actor or proposal. Use the existing authenticated executor
-- only inside the verified decision, restoring the transaction's prior subject.
create or replace function public.wa_decide(job bigint,claim uuid,source_key text,reply_to text,decision text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb; original text:=current_setting('request.jwt.claim.sub',true); target uuid; r jsonb;
begin
  if decision is null or decision not in ('confirm','reject') then return null; end if;
  a:=public.wa_authority(job,claim);
  if a is null or not (a->'scopes' ? 'tasks.propose') then return null; end if;
  select s.proposal_id into target from public.wa_jobs j
    join public.wa_jobs s on s.binding=j.binding and s.subject=j.subject and s.grants=j.grants and s.id<j.id
    join public.action_proposals p on p.id=s.proposal_id and p.connection_id=s.binding
    where j.id=job and j.lease=claim and j.phase='inbox' and s.phase='sent'
      and s.event_key=source_key and s.sent_digest=reply_to and p.actor_id=(a->>'actor')::uuid
      and p.family_id=(a->>'family')::uuid and p.expires_at>clock_timestamp() for update of j;
  if not found then return null; end if;
  perform set_config('request.jwt.claim.sub',a->>'actor',true);
  r:=public.task_proposal(decision,target);
  perform set_config('request.jwt.claim.sub',coalesce(original,''),true);
  return r;
end;
$$;
revoke all on function public.wa_reserve(bigint,uuid,int,text),public.wa_clarify(bigint,uuid,text),
  public.wa_prepare(bigint,uuid,jsonb),public.wa_decide(bigint,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.wa_reserve(bigint,uuid,int,text),public.wa_clarify(bigint,uuid,text),
  public.wa_prepare(bigint,uuid,jsonb),public.wa_decide(bigint,uuid,text,text,text) to service_role;

-- Fan out a single metered model result into separately confirmed jobs.
-- Keep siblings together even if another message arrived during inference.
create or replace function public.wa_split(job bigint,claim uuid,parts jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs;
begin
  if parts is null or jsonb_typeof(parts)<>'array' or jsonb_array_length(parts) not between 2 and 5 then
    return false;
  end if;
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox'
    and reserved and batch_id is null and proposal_id is null for update;
  if not found or public.wa_authority(job,claim) is null then return false; end if;
  insert into public.wa_jobs(event_key,subject,binding,payload,received_at,grants,reserved,batch_id)
    select part->>'key',j.subject,j.binding,part->>'payload',j.received_at,j.grants,true,j.id
      from jsonb_array_elements(parts) with ordinality as x(part,position) order by position;
  update public.wa_jobs set phase='sent',lease=null,payload=null where id=job;
  return true;
end;
$$;
revoke all on function public.wa_split(bigint,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wa_split(bigint,uuid,jsonb) to service_role;
create or replace function public.wa_claim_job()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs;
begin
  update public.wa_jobs set phase='dead',payload=null,lease=null
    where phase in ('inbox','outbox') and (received_at<=now()-interval '24 hours' or (attempts>=4 and available_at<=now()));
  select * into j from public.wa_jobs a where a.phase in ('inbox','outbox') and a.available_at<=now()
    and not exists(select 1 from public.wa_jobs b where b.subject=a.subject and (coalesce(b.batch_id,b.id),b.id)<(coalesce(a.batch_id,a.id),a.id) and b.phase in ('inbox','outbox'))
    order by a.id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.wa_jobs set attempts=attempts+1,lease=gen_random_uuid(),available_at=now()+interval '90 seconds'
    where id=j.id returning * into j;
  return to_jsonb(j);
end;
$$;
