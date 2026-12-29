-- A keyed digest is scoped to one connection. It disappears together with the
-- existing document link on revocation, consent changes or document deletion.
alter table public.wa_document_links add column if not exists file_digest text;
grant update(file_digest) on public.wa_document_links to service_role;
create index if not exists wa_document_digest on public.wa_document_links(binding,file_digest)
  where file_digest is not null;
alter table public.wa_jobs add column if not exists failure_only boolean not null default false;

-- Keep the existing staging, quota and OCR transaction. A repeated attachment
-- reuses only the sender's own linked source, never another family member's.
create or replace function public.wa_commit_upload(job bigint, claim uuid, source_key text, reply_to text,
  doc uuid, path text, mime text, metered boolean, fingerprint text, filename text,
  failure_key text, failure_body text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare j public.wa_jobs; a jsonb; previous uuid; kind text;
begin
  select * into j from public.wa_jobs where id=job and lease=claim and phase='inbox' for update;
  if not found or j.file_ref is not null or fingerprint is null or fingerprint !~ '^[a-f0-9]{64}$'
    or metered is null or (failure_key is null)<>(failure_body is null)
    or failure_key !~ '^[a-f0-9]{64}$' or length(failure_body) not between 1 and 32768
    then return null; end if;
  perform 1 from public.channel_connections where id=j.binding for share;
  a:=public.wa_authority(job,claim);
  if a is null or not ('tasks.read'=any(j.grants)) then return null; end if;
  perform 1 from public.user_consents where user_id=(a->>'actor')::uuid and ai_data_sharing='granted' for share;
  if not found then return null; end if;
  perform 1 from public.wa_upload_attempts where object_path=path and owner_job=job and owner_lease=claim
    and not expired and cleanup_after>now() for update;
  if not found then return null; end if;

  perform pg_advisory_xact_lock(hashtextextended(j.binding::text||fingerprint,153));
  select d.id into previous from public.wa_document_links l join public.documents d on d.id=l.document_id
    where l.binding=j.binding and l.file_digest=fingerprint and d.family_id=(a->>'family')::uuid
      and d.uploaded_by=(a->>'actor')::uuid and d.mime_type=mime and d.status<>'failed'
      and d.secret is null and d.document_type is distinct from 'credentials' and coalesce(d.corrections_text,'')=''
    order by d.created_at desc limit 1 for share of l,d;
  if previous is not null then
    if reply_to is null then
      if j.event_key is distinct from source_key then return null; end if;
    elsif not public.wa_file_edit(job,claim,'cancel',source_key,reply_to,null,null,null,null) then return null;
    end if;
    update public.wa_jobs set file_ref=previous where id=job;
    -- The unreferenced staged object is collected by the existing cleanup worker.
    update public.wa_upload_attempts set cleanup_after=now() where object_path=path;
    return previous;
  end if;
  kind:=case when reply_to is null then 'direct_' else '' end || case when metered then 'save_metered' else 'save' end;
  if not public.wa_file_edit(job,claim,kind,source_key,reply_to,null,doc,path,mime) then return null; end if;
  update public.wa_document_links set file_digest=fingerprint where document_id=doc and binding=j.binding;
  if length(filename) between 1 and 200 and filename !~ '[[:cntrl:]/\\]' then
    update public.documents set original_filename=filename where id=doc;
  end if;
  if failure_key is not null then
    update public.wa_jobs set waiting_key=failure_key,waiting_body=failure_body,failure_only=true where id=job;
  end if;
  return doc;
end;
$$;
revoke all on function public.wa_commit_upload(bigint,uuid,text,text,uuid,text,text,boolean,text,text,text,text) from public,anon,authenticated;
grant execute on function public.wa_commit_upload(bigint,uuid,text,text,uuid,text,text,boolean,text,text,text,text) to service_role;

-- A successful upload with no question needs no second message. On failure,
-- prefer an already queued question over a redundant status notification.
create or replace function public.wa_release_files()
returns void language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_jobs j set waiting_key=null,waiting_body=null where j.waiting_key is not null
    and (j.phase='dead' or j.received_at<=now()-interval '24 hours' or not exists(
      select from public.wa_jobs s where s.id=coalesce(j.file_origin,j.id) and s.file_ref is not null
        and s.received_at>now()-interval '24 hours'));
  with ready as (
    select j.id, j.waiting_key, j.waiting_body, j.binding, j.grants, j.subject, j.received_at, s.id as source,
      (not j.failure_only or (d.status='failed' and not exists(
        select from public.wa_jobs q where q.file_origin=s.id and q.waiting_key is not null
          and q.phase='sent' and q.binding=j.binding and q.grants=j.grants and q.subject=j.subject
      ))) as deliver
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
      select waiting_key,waiting_body,binding,grants,subject,received_at,source from ready where deliver
    on conflict(event_key) do nothing returning event_key
  )
  update public.wa_jobs set waiting_key=null,waiting_body=null where id in (select id from ready);
end;
$$;
