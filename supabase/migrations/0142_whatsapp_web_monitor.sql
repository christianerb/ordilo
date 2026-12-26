-- One private, expiring public-page monitor per binding. Store neither
-- the page text nor the URL/keyword in plaintext.
create table if not exists public.wa_web_monitor (
  binding uuid primary key references public.channel_connections(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  sealed text not null check(length(sealed) between 32 and 4096),
  expires_at timestamptz not null default now()+interval '90 days'
);
alter table public.wa_web_monitor enable row level security;
alter table public.wa_web_monitor force row level security;
revoke all on public.wa_web_monitor from public,anon,authenticated;
grant select,insert,update,delete on public.wa_web_monitor to service_role;

create or replace function public.wa_monitor(
  p_binding uuid,p_actor uuid,p_op text,p_sealed text default null,p_version uuid default null,
  p_job bigint default null,p_claim uuid default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if public.wa_source_edit(p_actor,p_binding,'list') is null then return null; end if;
  if p_op in ('poll','checkpoint') then
    perform 1 from public.wa_proactive_schedules where binding=p_binding and morning_enabled for share;
    if not found then return null; end if;
  else
    if public.wa_memory_read(p_job,p_claim) is null or not exists(
      select from public.wa_jobs where id=p_job and (phase='inbox' or (p_op='valid' and phase='outbox')) and binding=p_binding
    ) then return null; end if;
  end if;
  if p_op='valid' then
    return (select jsonb_build_object('revision',revision) from public.wa_web_monitor
      where binding=p_binding and revision=p_version and expires_at>now());
  end if;
  if p_op='stop' then
    delete from public.wa_web_monitor where binding=p_binding;
  elsif p_op='start' and p_sealed is not null then
    insert into public.wa_web_monitor(binding,sealed) values(p_binding,p_sealed)
      on conflict(binding) do update set sealed=excluded.sealed,expires_at=excluded.expires_at,revision=gen_random_uuid()
      where public.wa_web_monitor.expires_at<=now();
    if not found then return null; end if;
  elsif p_op='checkpoint' and p_sealed is not null then
    update public.wa_web_monitor set sealed=p_sealed,revision=gen_random_uuid()
      where binding=p_binding and revision=p_version and expires_at>now();
    if not found then return null; end if;
  elsif p_op not in ('poll','read') then return null;
  end if;
  return coalesce((select jsonb_build_object('sealed',sealed,'revision',revision,'expires',expires_at)
    from public.wa_web_monitor where binding=p_binding and expires_at>now()),'{}'::jsonb);
end
$$;
revoke all on function public.wa_monitor(uuid,uuid,text,text,uuid,bigint,uuid) from public,anon,authenticated;
grant execute on function public.wa_monitor(uuid,uuid,text,text,uuid,bigint,uuid) to service_role;
select cron.schedule('wa-monitor-expire','21 2 * * *',
  $job$delete from public.wa_web_monitor where expires_at<=now()$job$);

create or replace function public.wa_forget_monitor()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='channel_connections' then
    delete from public.wa_web_monitor where binding=old.id;
  elsif tg_table_name='family_memberships' then
    delete from public.wa_web_monitor s using public.channel_connections c
      where c.id=s.binding and c.family_id=old.family_id and c.actor_id=old.user_id;
  else
    delete from public.wa_web_monitor s using public.channel_connections c
      where c.id=s.binding and c.actor_id=old.user_id;
  end if;
  return null;
end;
$$;
revoke all on function public.wa_forget_monitor() from public,anon,authenticated;
drop trigger if exists wa_monitor_binding_reset on public.channel_connections;
create trigger wa_monitor_binding_reset after update on public.channel_connections
  for each row when ((old.actor_id,old.family_id,old.subject_digest,old.activated_at,old.revoked_at,old.grants)
  is distinct from (new.actor_id,new.family_id,new.subject_digest,new.activated_at,new.revoked_at,new.grants))
  execute function public.wa_forget_monitor();
drop trigger if exists wa_monitor_ownership_reset on public.family_memberships;
create trigger wa_monitor_ownership_reset after update on public.family_memberships
  for each row when ((old.role,old.family_id,old.user_id) is distinct from (new.role,new.family_id,new.user_id))
  execute function public.wa_forget_monitor();
drop trigger if exists wa_monitor_consent_reset on public.user_consents;
create trigger wa_monitor_consent_reset after update on public.user_consents
  for each row when ((old.ai_data_sharing,old.user_id) is distinct from (new.ai_data_sharing,new.user_id))
  execute function public.wa_forget_monitor();
drop trigger if exists wa_monitor_consent_delete on public.user_consents;
create trigger wa_monitor_consent_delete after delete on public.user_consents
  for each row execute function public.wa_forget_monitor();
