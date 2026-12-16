-- Context is encrypted separately from the outbox. wa_finish sets available_at
-- to the dispatch time when it records the provider's message digest.
alter table public.wa_jobs add column if not exists agent_context text;

create or replace function public.wa_agent_outbox(job bigint, claim uuid, content text, sealed text, actor uuid, family uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare a jsonb;
begin
  a := public.wa_authority(job,claim);
  if a is null or (a->>'actor')::uuid is distinct from actor or (a->>'family')::uuid is distinct from family
    or not (a->'scopes' ? 'tasks.read') or length(sealed)>65536 then return false; end if;
  if not public.wa_finish(job,claim,'outbox',content) then return false; end if;
  if exists(select from public.user_consents u where u.user_id=actor and u.ai_data_sharing='granted') then
    update public.wa_jobs set agent_context=sealed where id=job;
  end if;
  return true;
end;
$$;

create or replace function public.wa_agent_context(job bigint, claim uuid, reply_to text default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  with active as (
    select j.*,public.wa_authority(job,claim) as a from public.wa_jobs j
    where j.id=job and j.phase='inbox' and j.lease=claim
  ), recent as (
    select s.event_key,s.agent_context,s.sent_digest,s.available_at,s.id
    from active j join public.wa_jobs s on s.binding=j.binding and s.subject=j.subject and s.grants=j.grants
    join public.user_consents u on u.user_id=(j.a->>'actor')::uuid and u.ai_data_sharing='granted'
    where j.a->'scopes' ? 'tasks.read' and s.phase='sent' and s.sent_digest is not null
      and s.available_at>now()-interval '30 minutes'
      and coalesce(s.batch_id,s.id)<coalesce(j.batch_id,j.id)
    order by s.available_at desc,s.id desc limit 6
  )
  select case when agent_context is not null then jsonb_build_object('source',event_key,'sealed',agent_context) end
    from recent where reply_to is null or sent_digest=reply_to
    order by available_at desc,id desc limit 1;
$$;
revoke all on function public.wa_agent_context(bigint,uuid,text),
  public.wa_agent_outbox(bigint,uuid,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.wa_agent_context(bigint,uuid,text),
  public.wa_agent_outbox(bigint,uuid,text,text,uuid,uuid) to service_role;

-- A later re-grant must not restore the previous conversation.
create or replace function public.wa_forget_agent()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='channel_connections' then
    update public.wa_jobs set agent_context=null where binding=old.id and agent_context is not null;
  else
    update public.wa_jobs j set agent_context=null from public.channel_connections c
      where c.id=j.binding and c.actor_id=old.user_id and j.agent_context is not null;
  end if;
  return null;
end;
$$;
revoke all on function public.wa_forget_agent() from public,anon,authenticated;
drop trigger if exists wa_forget_binding on public.channel_connections;
create trigger wa_forget_binding after update of actor_id,family_id,grants,subject_digest,revoked_at,activated_at
  on public.channel_connections for each row execute function public.wa_forget_agent();
drop trigger if exists wa_forget_consent on public.user_consents;
create trigger wa_forget_consent after update of ai_data_sharing or delete
  on public.user_consents for each row execute function public.wa_forget_agent();
drop trigger if exists wa_forget_role on public.family_memberships;
create trigger wa_forget_role after update of role on public.family_memberships
  for each row execute function public.wa_forget_agent();

select cron.schedule('ordilo-wa-agent-cleanup','* * * * *',$job$
  with ranked as (
    select id,row_number() over(partition by binding order by available_at desc,id desc) as position
    from public.wa_jobs where phase='sent' and sent_digest is not null
  )
  update public.wa_jobs set agent_context=null where agent_context is not null
    and (phase='dead' or (phase='sent' and available_at<=now()-interval '30 minutes')
      or id in (select id from ranked where position>6));
$job$);
