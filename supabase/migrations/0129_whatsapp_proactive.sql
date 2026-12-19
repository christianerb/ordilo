-- Recurring proactive WhatsApp briefings (daily morning, weekly overview) and
-- daily family nudges, with encrypted recipient storage, 24h window tracking,
-- quiet hours, and per-day deduplication.

create table if not exists public.wa_proactive_schedules (
  binding uuid primary key references public.channel_connections(id) on delete cascade,
  sealed_recipient text check (sealed_recipient is null or length(sealed_recipient) between 1 and 512),
  morning_enabled boolean not null default false,
  morning_time text not null default '07:30' check (morning_time ~ '^(?:[01]\d|2[0-3]):[0-5]\d$'),
  weekly_enabled boolean not null default false,
  weekly_day smallint not null default 0 check (weekly_day between 0 and 6),
  weekly_time text not null default '18:00' check (weekly_time ~ '^(?:[01]\d|2[0-3]):[0-5]\d$'),
  nudges_enabled boolean not null default false,
  quiet_start text not null default '20:00' check (quiet_start ~ '^(?:[01]\d|2[0-3]):[0-5]\d$'),
  quiet_end text not null default '08:00' check (quiet_end ~ '^(?:[01]\d|2[0-3]):[0-5]\d$'),
  timezone text not null default 'Europe/Berlin',
  last_inbound_at timestamptz,
  last_morning_day date,
  last_weekly_day date,
  last_nudge_day date,
  updated_at timestamptz not null default now()
);

alter table public.wa_proactive_schedules enable row level security;
alter table public.wa_proactive_schedules force row level security;

revoke all on public.wa_proactive_schedules from public, anon, authenticated;
grant select, insert, update, delete on public.wa_proactive_schedules to service_role;

create or replace function public.wa_proactive_eligible(p_limit int default 25)
returns table (
  binding uuid,
  actor_id uuid,
  family_id uuid,
  subject_digest text,
  grants text[],
  sealed_recipient text,
  morning_enabled boolean,
  morning_time text,
  weekly_enabled boolean,
  weekly_day smallint,
  weekly_time text,
  nudges_enabled boolean,
  quiet_start text,
  quiet_end text,
  timezone text,
  last_inbound_at timestamptz,
  last_morning_day date,
  last_weekly_day date,
  last_nudge_day date,
  personal_sealed text,
  family_sealed text
)
language sql stable security invoker set search_path='' as $$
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
    fm.sealed as family_sealed
  from public.wa_proactive_schedules s
  join public.channel_connections c on c.id = s.binding
  join public.user_consents u on u.user_id = c.actor_id and u.ai_data_sharing = 'granted'
  join public.family_memberships mem on mem.user_id = c.actor_id and mem.family_id = c.family_id
  left join public.wa_memory m on m.binding = c.id
  left join public.family_memory fm on fm.family_id = c.family_id
  where c.channel = 'whatsapp'
    and c.revoked_at is null
    and c.activated_at is not null
    and mem.role in ('owner', 'adult')
    and 'tasks.read' = any(c.grants)
    and (s.morning_enabled or s.weekly_enabled or s.nudges_enabled)
  order by s.updated_at asc
  limit greatest(1, least(coalesce(p_limit, 25), 100));
$$;

revoke all on function public.wa_proactive_eligible(int) from public, anon, authenticated;
grant execute on function public.wa_proactive_eligible(int) to service_role;

-- Run every 15 minutes when at least one proactive schedule is active.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ordilo-wa-proactive';
    perform cron.schedule(
      'ordilo-wa-proactive',
      '*/15 * * * *',
      $job$
        select public.invoke_scheduled_endpoint('/api/whatsapp/proactive', 'POST')
        where exists (
          select 1 from public.wa_proactive_schedules
          where morning_enabled or weekly_enabled or nudges_enabled
        );
      $job$
    );
  end if;
end $$;
