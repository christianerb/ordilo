-- A rotating snapshot, never an iCloud password. Reuse the personal account
-- lifecycle so that a membership or consent change also invalidates devices.
alter table public.wa_personal_sources drop constraint if exists wa_personal_sources_source_check;
alter table public.wa_personal_sources add constraint wa_personal_sources_source_check
  check(source in ('gmail','google-calendar','outlook','outlook-calendar','apple-calendar'));

create or replace function public.wa_apple_snapshot(
  p_actor uuid,p_binding uuid,p_operation text,p_device uuid default null,p_sealed text default null
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if public.wa_source_edit(p_actor,p_binding,'list') is null then return false; end if;
  if p_operation='stop' then
    delete from public.wa_personal_sources where binding=p_binding and source='apple-calendar'
      and (p_device is null or challenge=p_device);
    return true;
  end if;
  if p_operation='check' then
    return exists(select from public.wa_personal_sources
      where binding=p_binding and source='apple-calendar' and challenge=p_device);
  end if;
  if p_device is null or p_sealed is null then return false; end if;
  if p_operation='start' then
    insert into public.wa_personal_sources(binding,source,challenge,sealed,expires_at)
      values(p_binding,'apple-calendar',p_device,p_sealed,now()+interval '5 days')
      on conflict(binding,source) do update set challenge=excluded.challenge,sealed=excluded.sealed,
        expires_at=excluded.expires_at,revision=gen_random_uuid();
    return true;
  elsif p_operation='refresh' then
    update public.wa_personal_sources set sealed=p_sealed,revision=gen_random_uuid(),expires_at=now()+interval '5 days'
      where binding=p_binding and source='apple-calendar' and challenge=p_device;
    return found;
  end if;
  return false;
end
$$;
revoke all on function public.wa_apple_snapshot(uuid,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.wa_apple_snapshot(uuid,uuid,text,uuid,text) to service_role;
-- A device may sync again after an absence. Retain its random identifier
-- while discarding all old event data.
select cron.schedule('wa-apple-expire','17 * * * *',
  $job$update public.wa_personal_sources set sealed=null,revision=gen_random_uuid()
       where source='apple-calendar' and sealed is not null and expires_at<=now()$job$);
