-- Only a previously delivered preview can be corrected. Keep the candidate
-- bound to the same authority and never accept a target ID from the model.
create or replace function public.wa_revision_sources(job bigint, claim uuid, reply_to text default null)
returns text[] language sql stable security invoker set search_path='' as $$
  select array(
    select s.event_key
    from public.wa_jobs j
    join public.wa_jobs s on s.binding=j.binding and s.subject=j.subject and s.grants=j.grants
      and coalesce(s.batch_id,s.id)<coalesce(j.batch_id,j.id)
    join public.action_proposals p on p.id=s.proposal_id and p.connection_id=j.binding
    join public.channel_connections c on c.id=j.binding and c.actor_id=p.actor_id and c.family_id=p.family_id
    where j.id=job and j.lease=claim and j.phase='inbox' and j.reserved
      and public.wa_authority(job,claim) is not null and 'tasks.propose'=any(j.grants)
      and s.phase='sent' and s.sent_digest is not null and (reply_to is null or s.sent_digest=reply_to)
      and p.action in ('tasks.create','tasks.update') and p.state='pending' and p.expires_at>now()
    order by s.available_at desc,s.id desc limit 2
  );
$$;

create or replace function public.wa_revise(job bigint,claim uuid,source_key text,patch jsonb,reply_to text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs; p public.action_proposals; command jsonb; result jsonb;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox' and reserved for update;
  if not found or public.wa_authority(job,claim) is null then return null; end if;
  if j.proposal_id is not null then return public.wa_prepare(job,claim,'{}'); end if;
  if jsonb_typeof(patch) is distinct from 'object' or patch='{}' or patch-array['title','due_date']<>'{}'
    or public.wa_revision_sources(job,claim,reply_to) is distinct from array[source_key] then return null; end if;

  select a.* into p from public.wa_jobs s join public.action_proposals a on a.id=s.proposal_id
    where s.event_key=source_key and a.connection_id=j.binding and a.state='pending'
      and a.action in ('tasks.create','tasks.update') and a.expires_at>clock_timestamp() for update of a;
  if not found then return null; end if;
  if p.target_id is not null then
    perform 1 from public.tasks where id=p.target_id and family_id=p.family_id and confirmed
      and status='open' and action_version=p.expected_version for share;
    if not found then return null; end if;
  end if;
  command:=jsonb_build_object('action',p.action,'id',p.target_id,'values',p.payload||patch);
  result:=public.wa_prepare(job,claim,command);
  if result is null then return null; end if;
  -- External proposals are immutable. Retire the original as rejected in
  -- the same transaction, without weakening guard_channel_execution.
  update public.action_proposals set state='rejected',payload=null where id=p.id;
  return result;
end;
$$;
revoke all on function public.wa_revision_sources(bigint,uuid,text),
  public.wa_revise(bigint,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.wa_revision_sources(bigint,uuid,text),
  public.wa_revise(bigint,uuid,text,jsonb,text) to service_role;
