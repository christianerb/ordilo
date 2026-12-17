-- Only a proposal, never a direct write. The encrypted preview supplies the old values.
create or replace function public.wa_undo_update(job bigint,claim uuid,reply_to text,source_key text,prior jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare target uuid; a jsonb;
begin
  a:=public.wa_authority(job,claim);
  if a is null or not (a->'scopes' ? 'tasks.propose') or
    public.wa_agent_context(job,claim,reply_to)->>'source' is distinct from source_key then return null; end if;
  select t.id into target from public.wa_jobs j
    join public.wa_jobs s on s.binding=j.binding and s.subject=j.subject and s.grants=j.grants
    join public.action_proposals p on p.id=s.proposal_id and p.connection_id=s.binding
    join public.tasks t on t.id=p.target_id and t.family_id=p.family_id
    where j.id=job and j.lease=claim and j.phase='inbox' and j.reserved and j.proposal_id is null
      and s.event_key=source_key and s.sent_digest=reply_to and s.phase='sent'
      and p.actor_id=(a->>'actor')::uuid and p.family_id=(a->>'family')::uuid
      and p.action='tasks.update' and p.state='completed' and t.action_version=p.expected_version+1
      and t.confirmed and t.status='open' for update of j,t;
  if not found then return null; end if;
  return public.wa_prepare(job,claim,jsonb_build_object('action','tasks.update','id',target,'values',prior));
end;
$$;
revoke all on function public.wa_undo_update(bigint,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.wa_undo_update(bigint,uuid,text,text,jsonb) to service_role;
