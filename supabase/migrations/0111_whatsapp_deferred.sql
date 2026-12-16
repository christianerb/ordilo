-- Keep deferred work out of the serial inbox until the file becomes readable.
-- Both the recipient and question remain encrypted with the future event key.
alter table public.wa_jobs add column if not exists waiting_key text;
alter table public.wa_jobs add column if not exists waiting_body text;
create index if not exists wa_waiting on public.wa_jobs(id) where waiting_key is not null;

create or replace function public.wa_wait_for_file(job bigint, claim uuid, doc uuid,
  next_key text, sealed text, acknowledgement text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox' for update;
  if not found or next_key is null or next_key !~ '^[a-f0-9]{64}$' or
    sealed is null or length(sealed) not between 1 and 32768 or acknowledgement is null or
    not public.wa_file_access(job,claim,doc) then return false; end if;
  perform 1 from public.wa_jobs s where s.id=coalesce(j.file_origin,j.id) and s.file_ref=doc
    and s.binding=j.binding and s.subject=j.subject and s.grants=j.grants for share;
  if not found then return false; end if;
  if not public.wa_finish(job,claim,'outbox',acknowledgement) then return false; end if;
  update public.wa_jobs set waiting_key=next_key,waiting_body=sealed where id=job;
  return true;
end;
$$;

create or replace function public.wa_release_files()
returns void language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_jobs j set waiting_key=null,waiting_body=null where j.waiting_key is not null
    and (j.phase='dead' or j.received_at<=now()-interval '24 hours' or not exists(
      select from public.wa_jobs s where s.id=coalesce(j.file_origin,j.id) and s.file_ref is not null
        and s.received_at>now()-interval '24 hours'));
  with ready as (
    select j.id, j.waiting_key, j.waiting_body, j.binding, j.grants, j.subject, j.received_at, s.id as source
    from public.wa_jobs j
    join public.wa_jobs s on s.id=coalesce(j.file_origin,j.id) and s.binding=j.binding
      and s.subject=j.subject and s.grants=j.grants and s.phase='sent' and s.sent_digest is not null
    join public.documents d on d.id=s.file_ref
    join public.channel_connections c on c.id=j.binding and c.family_id=d.family_id
      and c.actor_id=d.uploaded_by and c.revoked_at is null and c.activated_at is not null
      and c.subject_digest=j.subject and c.grants=j.grants
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    where j.phase='sent' and j.sent_digest is not null and j.waiting_key is not null
      and d.status in ('confirmed','analyzed','failed')
      and least(j.received_at,s.received_at)>now()-interval '24 hours'
    order by j.id limit 25 for update of j skip locked
  ), queued as (
    insert into public.wa_jobs(event_key,payload,binding,grants,subject,received_at,file_origin)
      select waiting_key,waiting_body,binding,grants,subject,received_at,source from ready
    on conflict(event_key) do nothing returning event_key
  )
  update public.wa_jobs set waiting_key=null,waiting_body=null where id in (select id from ready);
end;
$$;
revoke all on function public.wa_wait_for_file(bigint,uuid,uuid,text,text,text),public.wa_release_files()
  from public,anon,authenticated;
grant execute on function public.wa_wait_for_file(bigint,uuid,uuid,text,text,text),public.wa_release_files() to service_role;
select cron.schedule('ordilo-wa-files','* * * * *','select public.wa_release_files()');

-- Status messages carry no excerpts and may precede successful analysis.
-- Preserve the stricter wa_file_access check for messages with document text.
create or replace function public.wa_file_status_allowed(job bigint,claim uuid,doc uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(
    select from public.wa_jobs j join public.wa_jobs s on s.id=j.file_origin
      and s.binding=j.binding and s.subject=j.subject and s.grants=j.grants
    join public.channel_connections c on c.id=j.binding
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    join public.documents d on d.id=s.file_ref and d.family_id=c.family_id and d.uploaded_by=c.actor_id
    where j.id=job and j.phase='outbox' and public.wa_authority(job,claim) is not null
      and s.id<j.id and s.phase='sent' and s.sent_digest is not null and s.file_ref=doc
      and s.received_at>now()-interval '24 hours'
  );
$$;
revoke all on function public.wa_file_status_allowed(bigint,uuid,uuid) from public,anon,authenticated;
grant execute on function public.wa_file_status_allowed(bigint,uuid,uuid) to service_role;
