-- Only the invited adult can take over a single family appointment.
-- Check the invitation and live calendar in the same transaction that
-- commits the encrypted answer, response and partner notification.
create or replace function public.wa_accept_handoff(
  job bigint, claim uuid, expected uuid, sealed_value text, content text,
  expected_family uuid, family_sealed text, target uuid, ticket_key text,
  origin_binding uuid, new_member uuid, prior_member uuid, appointment jsonb
) returns boolean language plpgsql security invoker set search_path='' as $$
declare
  j public.wa_jobs;
  a jsonb;
  fam uuid;
  recipient uuid;
  ev public.calendar_events;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox'
    and research_parent is null and batch_id is null for update;
  if not found or expected_family is null or target is null or appointment is null then return false; end if;
  perform 1 from public.channel_connections where id in (origin_binding,j.binding) order by id for update;
  a := public.wa_authority(job,claim);
  if a is null or not (a->'scopes' ?& array['tasks.read','tasks.propose']) then return false; end if;
  fam := (a->>'family')::uuid;
  recipient := (a->>'actor')::uuid;
  if target=recipient then return false; end if;
  perform 1 from public.channel_connections c
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    join public.family_memberships m on m.family_id=fam and m.user_id=c.actor_id and m.role in ('owner','adult')
    where c.id=origin_binding and c.actor_id=target and c.family_id=fam and c.channel='whatsapp'
      and c.revoked_at is null and c.activated_at is not null
      and c.grants @> array['tasks.read','tasks.propose']::text[] for share of m,u;
  if not found then return false; end if;
  perform 1 from public.families where id=fam for update;
  perform 1 from public.family_members where family_id=fam and id=new_member and linked_user_id=recipient for share;
  if not found then return false; end if;
  perform 1 from public.family_members where family_id=fam and id=prior_member and linked_user_id=target for share;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(fam::text,110));
  select * into ev from public.calendar_events where family_id=fam and id=(appointment->>'id')::uuid
    and recurrence='none' and document_id is null and starts_on=ends_on
    and (starts_on+coalesce(starts_time,'23:59:59'::time)) > (now() at time zone 'Europe/Berlin')
    and (responsible_member_id=prior_member or (responsible_member_id is null and created_by=target))
    for update;
  if not found or jsonb_build_object(
    'id',ev.id,'title',ev.title,'starts_on',ev.starts_on,'ends_on',ev.ends_on,
    'starts_time',ev.starts_time,'ends_time',ev.ends_time,'all_day',ev.all_day,
    'location',ev.location,'responsible_member_id',ev.responsible_member_id,'created_by',ev.created_by,
    'recurrence',ev.recurrence,'document_id',ev.document_id
  ) is distinct from appointment then return false; end if;
  if not public.wa_partner_save(job,claim,expected,sealed_value,content,expected_family,
      family_sealed,target,ticket_key,false) then return false; end if;
  update public.calendar_events set responsible_member_id=new_member where family_id=fam and id=ev.id;
  if not found then raise exception 'Lost appointment'; end if;
  return true;
end $$;

revoke all on function public.wa_accept_handoff(bigint,uuid,uuid,text,text,uuid,text,uuid,text,uuid,uuid,uuid,jsonb)
  from public, anon, authenticated;
grant execute on function public.wa_accept_handoff(bigint,uuid,uuid,text,text,uuid,text,uuid,text,uuid,uuid,uuid,jsonb)
  to service_role;
