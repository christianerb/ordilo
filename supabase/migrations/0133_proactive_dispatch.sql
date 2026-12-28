-- Service-only projection shared by scanning, final authorization and push delivery.
create or replace view public.wa_proactive_current with (security_invoker=true) as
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
    fm.sealed as family_sealed,
    s.updated_at, t.local_now::date as local_day,
    s.morning_enabled and s.last_morning_day is distinct from t.local_now::date
      and t.local_now - (t.local_now::date + s.morning_time::time) >= interval '0'
      and t.local_now - (t.local_now::date + s.morning_time::time) < interval '29 minutes' as morning_due,
    s.weekly_enabled and s.last_weekly_day is distinct from t.local_now::date
      and extract(dow from t.local_now) = s.weekly_day
      and t.local_now - (t.local_now::date + s.weekly_time::time) >= interval '0'
      and t.local_now - (t.local_now::date + s.weekly_time::time) < interval '29 minutes' as weekly_due,
    s.nudges_enabled and s.last_nudge_day is distinct from t.local_now::date
      and t.local_now::time >= time '09:00' and t.local_now::time < time '19:00'
      and case when s.quiet_start <= s.quiet_end
        then t.local_now::time < s.quiet_start::time or t.local_now::time >= s.quiet_end::time
        else t.local_now::time >= s.quiet_end::time and t.local_now::time < s.quiet_start::time end as nudge_due
  from public.wa_proactive_schedules s
  join public.channel_connections c on c.id = s.binding
  join public.user_consents u on u.user_id = c.actor_id and u.ai_data_sharing = 'granted'
  join public.family_memberships mem on mem.user_id = c.actor_id and mem.family_id = c.family_id
  left join public.wa_memory m on m.binding = c.id
  left join public.family_memory fm on fm.family_id = c.family_id
  cross join lateral (select now() at time zone s.timezone as local_now) t
  where c.channel = 'whatsapp'
    and c.revoked_at is null
    and c.activated_at is not null
    and mem.role in ('owner', 'adult')
    and 'tasks.read' = any(c.grants)
    and (s.morning_enabled or s.weekly_enabled or s.nudges_enabled)
    and not public.wa_learning_pending(c.id,c.family_id,null);
revoke all on public.wa_proactive_current from public, anon, authenticated;
grant select on public.wa_proactive_current to service_role;

create or replace function public.wa_proactive_page(p_after uuid default null)
returns setof public.wa_proactive_current language sql stable security invoker set search_path='' as $$
  select * from public.wa_proactive_current
  where (p_after is null or binding > p_after) and (morning_due or weekly_due or nudge_due)
  order by binding limit 25;
$$;

-- Reserve before external I/O. A lost provider acknowledgement must not trigger a replay.
create or replace function public.wa_proactive_claim(p_binding uuid,p_kind text,p_day date,p_version timestamptz)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.wa_proactive_schedules where binding=p_binding for update;
  update public.wa_proactive_schedules s set
    last_morning_day=case when p_kind='morning' then p_day else s.last_morning_day end,
    last_weekly_day=case when p_kind='weekly' then p_day else s.last_weekly_day end,
    last_nudge_day=case when p_kind='nudge' then p_day else s.last_nudge_day end
  from public.wa_proactive_current v
  where s.binding=p_binding and v.binding=s.binding and v.local_day=p_day and v.updated_at=p_version
    and case p_kind when 'morning' then v.morning_due when 'weekly' then v.weekly_due
      when 'nudge' then v.nudge_due else false end;
  return found;
end $$;

create or replace function public.wa_proactive_push_allowed(p_actor uuid,p_family uuid,p_event text)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select from public.wa_proactive_current v
    where v.actor_id=p_actor and v.family_id=p_family and
      (v.morning_enabled and v.last_morning_day=v.local_day and p_event='proactive:morning:'||v.binding||':'||to_char(v.local_day,'YYYY-MM-DD')
       or v.weekly_enabled and v.last_weekly_day=v.local_day and p_event='proactive:weekly:'||v.binding||':'||to_char(v.local_day,'YYYY-MM-DD')
       or v.nudges_enabled and v.last_nudge_day=v.local_day and p_event='proactive:nudge:'||v.binding||':'||to_char(v.local_day,'YYYY-MM-DD')));
$$;

revoke all on function public.wa_proactive_page(uuid) from public, anon, authenticated;
grant execute on function public.wa_proactive_page(uuid) to service_role;
revoke all on function public.wa_proactive_claim(uuid,text,date,timestamptz) from public, anon, authenticated;
grant execute on function public.wa_proactive_claim(uuid,text,date,timestamptz) to service_role;
revoke all on function public.wa_proactive_push_allowed(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.wa_proactive_push_allowed(uuid,uuid,text) to service_role;
