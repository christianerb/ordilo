-- Store provenance without retaining a chat or a media handle. Changing access
-- removes the chat link. The family keeps its document until it deletes it.
create table if not exists public.wa_document_links (
  document_id uuid primary key references public.documents(id) on delete cascade,
  binding uuid not null references public.channel_connections(id) on delete cascade
);
create index if not exists wa_document_links_binding on public.wa_document_links(binding);
alter table public.wa_document_links enable row level security;
alter table public.wa_document_links force row level security;
revoke all on public.wa_document_links from public,anon,authenticated;
grant select,insert,delete on public.wa_document_links to service_role;

create or replace function public.wa_reset_files()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='channel_connections' then
    if (old.actor_id,old.family_id,old.subject_digest,old.grants,old.activated_at,old.revoked_at)
      is not distinct from (new.actor_id,new.family_id,new.subject_digest,new.grants,new.activated_at,new.revoked_at)
      then return null; end if;
    delete from public.wa_document_links where binding=old.id;
    update public.wa_jobs set file_offer=null,file_ref=null where binding=old.id and (file_offer is not null or file_ref is not null);
  elsif tg_table_name='family_memberships' then
    if tg_op='UPDATE' and (old.role,old.family_id,old.user_id) is not distinct from (new.role,new.family_id,new.user_id)
      then return null; end if;
    delete from public.wa_document_links l using public.channel_connections c
      where c.id=l.binding and c.actor_id=old.user_id and c.family_id=old.family_id;
    update public.wa_jobs j set file_offer=null,file_ref=null from public.channel_connections c
      where c.id=j.binding and c.actor_id=old.user_id and c.family_id=old.family_id
        and (file_offer is not null or file_ref is not null);
  else
    if tg_op='UPDATE' and (old.ai_data_sharing,old.user_id) is not distinct from (new.ai_data_sharing,new.user_id)
      then return null; end if;
    delete from public.wa_document_links l using public.channel_connections c
      where c.id=l.binding and c.actor_id=old.user_id;
    update public.wa_jobs j set file_offer=null,file_ref=null from public.channel_connections c
      where c.id=j.binding and c.actor_id=old.user_id and (file_offer is not null or file_ref is not null);
  end if;
  return null;
end;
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
  -- A media webhook is itself the source. Never convert an old button or
  -- a different job into a direct upload. Keep issued legacy buttons working.
  if kind in ('direct_stage','direct_save','direct_save_metered') then
    if reply_to is not null or j.event_key is distinct from source_key or j.file_ref is not null
      or not ('tasks.read'=any(j.grants)) then return false; end if;
    kind:=substr(kind,8);
  else
    select * into src from public.wa_jobs where event_key=source_key and subject=j.subject and binding=j.binding
      and grants=j.grants and id<job and phase='sent' and sent_digest=reply_to and file_offer is not null
      and received_at>now()-interval '24 hours' for update;
    if not found then return false; end if;
  end if;
  if kind in ('stage','save','save_metered') then
    if path is null or doc is null or split_part(path,'/',1)<>f::text or split_part(path,'/',2)<>doc::text
      or path !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}/WhatsApp[.](pdf|jpg|png)$'
      then return false; end if;
    if mime is null or mime<>(case split_part(path,'.',-1) when 'pdf' then 'application/pdf'
        when 'jpg' then 'image/jpeg' else 'image/png' end) then return false; end if;
  end if;
  if kind='stage' then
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
    insert into public.wa_document_links(document_id,binding) values(doc,j.binding);
    insert into public.processing_jobs(family_id,document_id,job_type,payload) values(f,doc,'ocr','{}');
    delete from public.wa_upload_attempts where object_path=path;
    update public.wa_jobs set file_ref=doc where id=job;
  elsif kind is distinct from 'cancel' then return false;
  end if;
  update public.wa_jobs set file_offer=null where id=src.id;
  return true;
end;
$$;

revoke all on function public.wa_file_edit(bigint,uuid,text,text,text,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.wa_file_edit(bigint,uuid,text,text,text,text,uuid,text,text) to service_role;

-- Publish the source document only. Extraction suggestions (tasks, facts,
-- people, dates) remain unconfirmed. Indexing uses the ordinary retry queue.
create or replace function public.wa_index_analyzed_file()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if current_user in ('service_role','postgres') and new.document_type is distinct from 'credentials'
    and new.secret is null and exists (
      select from public.wa_document_links l
      join public.channel_connections c on c.id=l.binding
      join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
      where l.document_id=new.id and c.actor_id=new.uploaded_by and c.family_id=new.family_id
        and c.revoked_at is null and c.activated_at is not null and 'tasks.read'=any(c.grants)
    ) then
    new.status:='confirmed';
    new.confirmed_at:=now();
    insert into public.processing_jobs(family_id,document_id,job_type,payload)
      values(new.family_id,new.id,'reindex','{}');
  end if;
  return new;
end;
$$;
revoke all on function public.wa_index_analyzed_file() from public,anon,authenticated;
drop trigger if exists wa_index_analyzed on public.documents;
create trigger wa_index_analyzed before update of status on public.documents
  for each row when (new.status='analyzed' and old.status='analyzing' and old.confirmed_at is null)
  execute function public.wa_index_analyzed_file();
