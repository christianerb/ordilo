-- A calendar proposal is separate from task permissions. A write requires
-- a per-binding pilot grant in the adapter and a signed reply to a sent offer.
alter table public.wa_jobs add column if not exists holiday_offer jsonb;
alter table public.wa_jobs add column if not exists holiday_result text;

create or replace function public.wa_holiday(job bigint,claim uuid,operation text,offer jsonb default null,
  source_key text default null,reply_to text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs; s public.wa_jobs; a jsonb; f uuid; actor uuid; first_day date; last_day date; label text; result text;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox' for update;
  if not found then return null; end if;
  perform 1 from public.channel_connections where id=j.binding for share;
  a:=public.wa_authority(job,claim);
  if a is null then return null; end if;
  f:=(a->>'family')::uuid; actor:=(a->>'actor')::uuid;
  perform 1 from public.user_consents where user_id=actor and ai_data_sharing='granted' for share;
  if not found then return null; end if;
  if j.holiday_result is not null then return jsonb_build_object('result',j.holiday_result); end if;
  if operation='prepare' then
    if offer->>'name' is null or offer->>'name' not in ('Herbstferien','Sommerferien','Weihnachtsferien','Maiferien','Frühjahrsferien')
      or offer->>'kind' is null or offer->>'kind' not in ('place','confirm') then return null; end if;
    update public.wa_jobs set holiday_offer=null where binding=j.binding and id<job and holiday_offer is not null;
    update public.wa_jobs set holiday_offer=offer where id=job;
    return offer;
  end if;
  select * into s from public.wa_jobs where binding=j.binding and subject=j.subject and grants=j.grants and id<job
    and phase='sent' and sent_digest is not null and holiday_offer is not null
    and received_at>now()-interval '15 minutes'
    and (case when operation='place' then holiday_offer->>'kind'='place' and
        (case when reply_to is null then id=(select max(id) from public.wa_jobs where binding=j.binding and id<job)
          else sent_digest=reply_to end)
      else event_key=source_key and sent_digest=reply_to and holiday_offer->>'kind'='confirm' end)
    order by id desc limit 1 for update;
  if not found then return null; end if;
  if operation='place' then return s.holiday_offer; end if;
  if operation='cancel' then result:='cancelled';
  elsif operation='confirm' then
    first_day:=(s.holiday_offer->>'start')::date;
    last_day:=(s.holiday_offer->>'end')::date;
    if first_day is null or last_day is null or last_day-first_day not between 0 and 55 then return null; end if;
    label:=(s.holiday_offer->>'name')||' Hamburg';
    perform pg_advisory_xact_lock(hashtextextended(f::text,110));
    if exists(select from public.calendar_events where family_id=f and starts_on=first_day and ends_on=last_day
        and all_day and lower(title) in (lower(label),lower(s.holiday_offer->>'name'))) then result:='exists';
    else
      insert into public.calendar_events(family_id,title,starts_on,ends_on,all_day,created_by,note)
        values(f,label,first_day,last_day,true,actor,'https://www.hamburg.de/leben-in-hamburg/ferien-feiertage-termine-378818');
      result:='saved';
    end if;
  else return null;
  end if;
  update public.wa_jobs set holiday_offer=null where id=s.id;
  update public.wa_jobs set holiday_result=result where id=job;
  return jsonb_build_object('result',result);
end;
$$;
revoke all on function public.wa_holiday(bigint,uuid,text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.wa_holiday(bigint,uuid,text,jsonb,text,text) to service_role;

create or replace function public.wa_reset_holiday()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='channel_connections' then
    if (old.actor_id,old.family_id,old.subject_digest,old.grants,old.activated_at,old.revoked_at)
      is not distinct from (new.actor_id,new.family_id,new.subject_digest,new.grants,new.activated_at,new.revoked_at)
      then return null; end if;
    update public.wa_jobs set holiday_offer=null where binding=old.id and holiday_offer is not null;
  elsif tg_table_name='family_memberships' then
    if tg_op='UPDATE' and (old.role,old.family_id,old.user_id) is not distinct from (new.role,new.family_id,new.user_id)
      then return null; end if;
    update public.wa_jobs j set holiday_offer=null from public.channel_connections c
      where c.id=j.binding and c.actor_id=old.user_id and c.family_id=old.family_id and j.holiday_offer is not null;
  else
    if tg_op='UPDATE' and (old.ai_data_sharing,old.user_id) is not distinct from (new.ai_data_sharing,new.user_id)
      then return null; end if;
    update public.wa_jobs j set holiday_offer=null from public.channel_connections c
      where c.id=j.binding and c.actor_id=old.user_id and j.holiday_offer is not null;
  end if;
  return null;
end;
$$;
revoke all on function public.wa_reset_holiday() from public,anon,authenticated;
drop trigger if exists wa_holiday_binding_reset on public.channel_connections;
create trigger wa_holiday_binding_reset after update of actor_id,family_id,subject_digest,grants,activated_at,revoked_at
  on public.channel_connections for each row execute function public.wa_reset_holiday();
drop trigger if exists wa_holiday_member_reset on public.family_memberships;
create trigger wa_holiday_member_reset after update of role,user_id,family_id or delete on public.family_memberships
  for each row execute function public.wa_reset_holiday();
drop trigger if exists wa_holiday_consent_reset on public.user_consents;
create trigger wa_holiday_consent_reset after update of ai_data_sharing,user_id or delete on public.user_consents
  for each row execute function public.wa_reset_holiday();
