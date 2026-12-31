-- Opaque receipts only. Keep the consent, schedule and daily send lock in one transaction.
create table if not exists public.wa_initiative_receipts (
  binding uuid not null references public.wa_proactive_schedules(binding) on delete cascade,
  local_day date not null,
  lane text not null check (lane in ('morning','nudge')),
  snapshot text not null check (snapshot ~ '^[0-9a-f]{64}$'),
  reserved_at timestamptz not null default now(),
  topic text check (topic ~ '^[0-9a-f]{64}$'),
  foreign key (binding) references public.wa_memory(binding) on delete cascade,
  primary key (binding,local_day,lane,snapshot)
);
alter table public.wa_initiative_receipts enable row level security;
alter table public.wa_initiative_receipts force row level security;
revoke all on public.wa_initiative_receipts from public,anon,authenticated;
grant select,insert,update,delete on public.wa_initiative_receipts to service_role;

create or replace function public.wa_initiative_guard(
  p_binding uuid, p_version timestamptz, p_day date, p_kind text,
  p_memory text, p_phase text, p_snapshot text default null, p_topic text default null
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.wa_proactive_schedules where binding=p_binding for update;
  perform 1 from public.wa_memory where binding=p_binding and sealed=p_memory for share;
  if not found or not exists (
    select from public.wa_proactive_current v
    where v.binding=p_binding and v.updated_at=p_version and v.local_day=p_day
      and v.personal_sealed=p_memory and v.sealed_recipient is not null
      and v.last_inbound_at > now()-interval '23 hours 30 minutes' and v.last_inbound_at <= now()
      and case p_kind when 'morning' then v.morning_due
          when 'nudge' then v.nudge_due and v.morning_enabled else false end
  ) then return false; end if;
  if p_phase='check' then return true; end if;
  if p_snapshot is null then return false; end if;
  if p_phase='reserve' then
    delete from public.wa_initiative_receipts
      where binding=p_binding and reserved_at <= now()-interval '7 days';
    -- At most one assessment per unchanged input, four in total per local day.
    if (select count(*) from public.wa_initiative_receipts
        where binding=p_binding and local_day=p_day) >= 4 then return false; end if;
    insert into public.wa_initiative_receipts(binding,local_day,lane,snapshot)
      values(p_binding,p_day,p_kind,p_snapshot) on conflict do nothing;
    return found;
  end if;
  if p_phase='deliver' and p_topic is not null and exists (
    select from public.wa_initiative_receipts where binding=p_binding and local_day=p_day
      and lane=p_kind and snapshot=p_snapshot and topic is null and reserved_at>now()-interval '1 minute'
  ) and not exists (
    select from public.wa_initiative_receipts where binding=p_binding and topic=p_topic
      and reserved_at>now()-interval '7 days'
  ) then
    if not public.wa_proactive_claim(p_binding,p_kind,p_day,p_version) then return false; end if;
    update public.wa_initiative_receipts set topic=p_topic
      where binding=p_binding and local_day=p_day and lane=p_kind and snapshot=p_snapshot;
    return true;
  end if;
  return false;
end $$;
revoke all on function public.wa_initiative_guard(uuid,timestamptz,date,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.wa_initiative_guard(uuid,timestamptz,date,text,text,text,text,text) to service_role;
