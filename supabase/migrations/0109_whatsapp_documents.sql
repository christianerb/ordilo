-- Short-lived, per-file capability. Removed with the owning WA job.
alter table public.wa_jobs add column if not exists file_offer text;
alter table public.wa_jobs add column if not exists file_ref uuid references public.documents(id) on delete set null;

alter table public.wa_jobs add column if not exists file_origin bigint references public.wa_jobs(id) on delete set null;

-- The ledger survives expired jobs and connection deletion. Only a
-- successful commit can retire a path before the cleanup worker sees it.
create table if not exists public.wa_upload_attempts (
  object_path text primary key,
  owner_job bigint not null,
  owner_lease uuid not null,
  expired boolean not null default false,
  cleanup_after timestamptz not null default now()+interval '15 minutes'
);
alter table public.wa_upload_attempts enable row level security;
alter table public.wa_upload_attempts force row level security;
revoke all on public.wa_upload_attempts from public,anon,authenticated;
grant select,insert,update,delete on public.wa_upload_attempts to service_role;

create or replace function public.wa_expired_uploads()
returns text[] language sql security invoker set search_path='' as $$
  with candidates as (
    select object_path from public.wa_upload_attempts a
      where cleanup_after<=now() and not exists(select from public.documents d where d.file_url=a.object_path)
      order by cleanup_after limit 20 for update skip locked
  ), claimed as (
    update public.wa_upload_attempts a set expired=true,cleanup_after=now()+interval '15 minutes'
      from candidates c where c.object_path=a.object_path returning a.object_path
  ) select array(select object_path from claimed);
$$;

create or replace function public.wa_removed_uploads(paths text[])
returns void language sql security invoker set search_path='' as $$
  delete from public.wa_upload_attempts where expired and object_path=any(paths);
$$;
revoke all on function public.wa_expired_uploads(),public.wa_removed_uploads(text[]) from public,anon,authenticated;
grant execute on function public.wa_expired_uploads(),public.wa_removed_uploads(text[]) to service_role;

create or replace function public.wa_file_context(job bigint,claim uuid,reply_to text default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('source',s.event_key,'offer',s.file_offer,'document',s.file_ref)
  from public.wa_jobs j join public.wa_jobs r on r.binding=j.binding and r.grants=j.grants and r.subject=j.subject
  join public.wa_jobs s on s.id=coalesce(r.file_origin,r.id) and s.binding=j.binding and s.grants=j.grants and s.subject=j.subject
  join public.channel_connections c on c.id=j.binding
  join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
  where j.id=job and j.phase='inbox' and public.wa_authority(job,claim) is not null
    and ((r.id=j.id and s.id=j.id and s.file_ref is not null) or (r.id<j.id and r.phase='sent'
      and r.sent_digest is not null and s.phase='sent' and s.sent_digest is not null))
    and s.received_at>now()-interval '24 hours'
    and (s.file_offer is not null or s.file_ref is not null)
    and (r.id=j.id or case when reply_to is null then r.id=(select max(p.id) from public.wa_jobs p where p.binding=j.binding and p.id<j.id)
      else r.sent_digest=reply_to end)
  order by r.id desc limit 1;
$$;

create or replace function public.wa_file_edit(job bigint,claim uuid,kind text,source_key text,
  reply_to text,sealed text,doc uuid,path text,mime text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs; a jsonb; f uuid; actor uuid; src public.wa_jobs;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox' for update;
  if not found then return false; end if;
  perform 1 from public.channel_connections where id=j.binding for share;
  a:=public.wa_authority(job,claim);
  if a is null then return false; end if;
  f:=(a->>'family')::uuid; actor:=(a->>'actor')::uuid;
  perform 1 from public.user_consents where user_id=actor and ai_data_sharing='granted' for share;
  if not found then return false; end if;
  if kind='reference' then
    update public.wa_jobs set file_origin=s.id from public.wa_jobs s
      where wa_jobs.id=job and s.event_key=source_key and s.binding=j.binding and s.subject=j.subject and s.grants=j.grants
        and s.phase='sent' and s.id<job and s.file_ref=doc and s.received_at>now()-interval '24 hours';
    return found;
  end if;
  if kind='offer' and sealed is not null then
    update public.wa_jobs set file_offer=sealed where id=job;
    return true;
  end if;
  select * into src from public.wa_jobs where event_key=source_key and subject=j.subject and binding=j.binding
    and grants=j.grants and id<job and phase='sent' and sent_digest=reply_to and file_offer is not null
    and received_at>now()-interval '24 hours' for update;
  if not found then return false; end if;
  if kind='stage' then
    if path is null or doc is null or split_part(path,'/',1)<>f::text or split_part(path,'/',2)<>doc::text
      or path !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}/WhatsApp[.](pdf|jpg|png)$'
      then return false; end if;
    insert into public.wa_upload_attempts(object_path,owner_job,owner_lease) values(path,job,claim);
    return true;
  end if;
  if kind in ('save','save_metered') then
    perform 1 from public.wa_upload_attempts where object_path=path and owner_job=job and owner_lease=claim
      and not expired and cleanup_after>now() for update;
    if not found then return false; end if;
    perform pg_advisory_xact_lock(hashtextextended(f::text,109));
    if (select count(*) from public.documents where family_id=f and created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')>=50
      then return false; end if;
    if kind='save_metered' then
      if (public.reserve_family_usage(f,'document_processing',1,'wa_'||source_key)->>'allowed')::boolean is not true
        then return false; end if;
    end if;
    insert into public.documents(id,family_id,uploaded_by,status,file_url,original_filename,mime_type,upload_key)
      values(doc,f,actor,'uploaded',path,split_part(path,'/',-1),mime,'wa_'||source_key);
    insert into public.processing_jobs(family_id,document_id,job_type,payload) values(f,doc,'ocr','{}');
    delete from public.wa_upload_attempts where object_path=path;
    update public.wa_jobs set file_ref=doc where id=job;
  elsif kind is distinct from 'cancel' then return false;
  end if;
  update public.wa_jobs set file_offer=null where id=src.id;
  return true;
end;
$$;

create or replace function public.wa_file_access(job bigint,claim uuid,doc uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(
    select from public.wa_jobs j join public.channel_connections c on c.id=j.binding
    join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
    join public.wa_jobs s on s.binding=c.id and s.subject=j.subject and s.grants=j.grants and s.file_ref=doc
    join public.documents d on d.id=s.file_ref and d.family_id=c.family_id and d.uploaded_by=c.actor_id
    where j.id=job and public.wa_authority(job,claim) is not null and s.received_at>now()-interval '24 hours'
      and (s.id=j.id or (s.id<j.id and s.phase='sent' and s.sent_digest is not null
        and (j.phase='inbox' or (j.file_origin=s.id and d.status in ('confirmed','analyzed')
          and d.document_type is distinct from 'credentials' and coalesce(d.corrections_text,'')=''))))
  );
$$;

create or replace function public.wa_reset_files()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='channel_connections' then
    if (old.actor_id,old.family_id,old.subject_digest,old.grants,old.activated_at,old.revoked_at)
      is not distinct from (new.actor_id,new.family_id,new.subject_digest,new.grants,new.activated_at,new.revoked_at)
      then return null; end if;
    update public.wa_jobs set file_offer=null,file_ref=null where binding=old.id and (file_offer is not null or file_ref is not null);
  elsif tg_table_name='family_memberships' then
    if tg_op='UPDATE' and (old.role,old.family_id,old.user_id) is not distinct from (new.role,new.family_id,new.user_id)
      then return null; end if;
    update public.wa_jobs j set file_offer=null,file_ref=null from public.channel_connections c
      where c.id=j.binding and c.actor_id=old.user_id and c.family_id=old.family_id
        and (file_offer is not null or file_ref is not null);
  else
    if tg_op='UPDATE' and (old.ai_data_sharing,old.user_id) is not distinct from (new.ai_data_sharing,new.user_id)
      then return null; end if;
    update public.wa_jobs j set file_offer=null,file_ref=null from public.channel_connections c
      where c.id=j.binding and c.actor_id=old.user_id and (file_offer is not null or file_ref is not null);
  end if;
  return null;
end;
$$;
drop trigger if exists wa_file_binding_reset on public.channel_connections;
create trigger wa_file_binding_reset after update of actor_id,family_id,subject_digest,grants,activated_at,revoked_at
  on public.channel_connections for each row execute function public.wa_reset_files();
drop trigger if exists wa_file_member_reset on public.family_memberships;
create trigger wa_file_member_reset after update of role,user_id,family_id or delete on public.family_memberships
  for each row execute function public.wa_reset_files();
drop trigger if exists wa_file_consent_reset on public.user_consents;
create trigger wa_file_consent_reset after update of ai_data_sharing,user_id or delete on public.user_consents
  for each row execute function public.wa_reset_files();
revoke all on function public.wa_reset_files(),public.wa_file_context(bigint,uuid,text),
  public.wa_file_access(bigint,uuid,uuid),public.wa_file_edit(bigint,uuid,text,text,text,text,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.wa_file_context(bigint,uuid,text),
  public.wa_file_access(bigint,uuid,uuid),public.wa_file_edit(bigint,uuid,text,text,text,text,uuid,text,text)
  to service_role;
