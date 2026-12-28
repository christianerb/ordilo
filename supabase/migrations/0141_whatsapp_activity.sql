-- A content-free timeline for the sender. Never retain a message, recipient,
-- document reference, title, provider URL or encrypted payload in this table.
create table if not exists public.wa_activity (
  binding uuid not null references public.channel_connections(id) on delete cascade,
  event_id bigint not null,
  happened_at timestamptz not null default now(),
  kind text not null check(kind in ('upload','file','calendar','proposal','research','reminder')),
  primary key(binding,event_id)
);
create index if not exists wa_activity_recent on public.wa_activity(binding,happened_at desc);
alter table public.wa_activity enable row level security;
alter table public.wa_activity force row level security;
revoke all on public.wa_activity from public,anon,authenticated;
grant select,insert,delete on public.wa_activity to service_role;

create or replace function public.wa_activity_record()
returns trigger language plpgsql security invoker set search_path='' as $$
declare category text;
begin
  if new.file_ref is not null then
    category:=case when exists(select from public.documents d where d.id=new.file_ref and d.upload_key='wa_'||new.event_key)
      then 'upload' else 'file' end;
  elsif new.file_origin is not null then category:='file';
  elsif new.calendar_cipher is not null or new.calendar_result is not null then category:='calendar';
  elsif new.proposal_id is not null then category:='proposal';
  elsif new.research_parent is not null then category:='research';
  elsif exists(select from public.wa_reminders r where r.binding=new.binding and r.next_key=new.event_key)
    then category:='reminder';
  else return new;
  end if;
  -- The old lease is still valid for this transaction's pre-update row.
  if public.wa_memory_read(old.id,old.lease) is null then return new; end if;
  insert into public.wa_activity(binding,event_id,kind) values(new.binding,new.id,category) on conflict do nothing;
  return new;
end
$$;
revoke all on function public.wa_activity_record() from public,anon,authenticated;
drop trigger if exists wa_record_sent on public.wa_jobs;
create trigger wa_record_sent before update of phase on public.wa_jobs for each row
  when (old.phase='outbox' and new.phase='sent' and new.sent_digest is not null and new.binding is not null)
  execute function public.wa_activity_record();

create or replace function public.wa_read_activity(job bigint,claim uuid,erase boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare b uuid;
begin
  select binding into b from public.wa_jobs where id=job and phase='inbox' and lease=claim for update;
  if b is null or public.wa_memory_read(job,claim) is null then return null; end if;
  if erase then delete from public.wa_activity where binding=b; end if;
  return jsonb_build_object('items',coalesce((select jsonb_agg(a order by a.stamp desc) from (
    select kind,happened_at stamp from public.wa_activity where binding=b and happened_at>now()-interval '90 days'
      order by happened_at desc,event_id desc limit 10) a),'[]'::jsonb));
end
$$;
revoke all on function public.wa_read_activity(bigint,uuid,boolean) from public,anon,authenticated;
grant execute on function public.wa_read_activity(bigint,uuid,boolean) to service_role;
select cron.schedule('wa-activity-expire','39 2 * * *',
  $job$delete from public.wa_activity where happened_at<=now()-interval '90 days'$job$);

create or replace function public.wa_forget_activity()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='channel_connections' then
    delete from public.wa_activity where binding=old.id;
  elsif tg_table_name='family_memberships' then
    delete from public.wa_activity s using public.channel_connections c
      where c.id=s.binding and c.family_id=old.family_id and c.actor_id=old.user_id;
  else
    delete from public.wa_activity s using public.channel_connections c
      where c.id=s.binding and c.actor_id=old.user_id;
  end if;
  return null;
end;
$$;
revoke all on function public.wa_forget_activity() from public,anon,authenticated;
drop trigger if exists wa_activity_binding_reset on public.channel_connections;
create trigger wa_activity_binding_reset after update on public.channel_connections
  for each row when ((old.actor_id,old.family_id,old.subject_digest,old.activated_at,old.revoked_at,old.grants)
  is distinct from (new.actor_id,new.family_id,new.subject_digest,new.activated_at,new.revoked_at,new.grants))
  execute function public.wa_forget_activity();
drop trigger if exists wa_activity_ownership_reset on public.family_memberships;
create trigger wa_activity_ownership_reset after update on public.family_memberships
  for each row when ((old.role,old.family_id,old.user_id) is distinct from (new.role,new.family_id,new.user_id))
  execute function public.wa_forget_activity();
drop trigger if exists wa_activity_consent_reset on public.user_consents;
create trigger wa_activity_consent_reset after update on public.user_consents
  for each row when ((old.ai_data_sharing,old.user_id) is distinct from (new.ai_data_sharing,new.user_id))
  execute function public.wa_forget_activity();
drop trigger if exists wa_activity_consent_delete on public.user_consents;
create trigger wa_activity_consent_delete after delete on public.user_consents
  for each row execute function public.wa_forget_activity();
