-- Keep one keyed digest of the original receipt per linked document. No
-- message bodies, raw Meta IDs, follow-up conversations or phone numbers.
alter table public.wa_document_links add column if not exists receipt_digest text;
grant update(receipt_digest) on public.wa_document_links to service_role;
create index if not exists wa_document_receipt on public.wa_document_links(binding,receipt_digest)
  where receipt_digest is not null;

create or replace function public.wa_link_receipt()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_document_links l set receipt_digest=new.sent_digest
    from public.documents d
    where l.document_id=new.file_ref and l.binding=new.binding and d.id=l.document_id
      and d.upload_key='wa_'||new.event_key and l.receipt_digest is null;
  return null;
end
$$;
revoke all on function public.wa_link_receipt() from public,anon,authenticated;
drop trigger if exists wa_link_receipt on public.wa_jobs;
create trigger wa_link_receipt after update on public.wa_jobs for each row
  when (new.phase='sent' and new.file_ref is not null and new.sent_digest is not null
    and new.file_origin is null and not new.file_result) execute function public.wa_link_receipt();

update public.wa_document_links l set receipt_digest=j.sent_digest
  from public.wa_jobs j join public.documents d on j.file_ref=d.id and d.upload_key='wa_'||j.event_key
  where l.document_id=d.id and l.binding=j.binding and l.receipt_digest is null
    and j.phase='sent' and j.sent_digest is not null and j.file_origin is null and not j.file_result;

-- Re-open a read reference only. Replaying a button or a deferred action
-- stays subject to its original short lifetime.
create or replace function public.wa_quoted_upload(job bigint,claim uuid,inbound_key text,receipt_key text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare doc uuid;
begin
  if public.wa_memory_read(job,claim) is null then return null; end if;
  select (array_agg(l.document_id))[1] into doc from public.wa_jobs j
    join public.wa_document_links l on j.binding=l.binding
    join public.documents d on l.document_id=d.id
    where j.id=job and j.phase='inbox' and (j.file_ref is null or j.file_ref=l.document_id)
      and (l.receipt_digest=receipt_key or d.upload_key='wa_'||inbound_key)
    having count(*)=1;
  if doc is not null and public.wa_open_upload(job,claim,doc) then return doc; end if;
  return null;
end
$$;
revoke all on function public.wa_quoted_upload(bigint,uuid,text,text) from public,anon,authenticated;
grant execute on function public.wa_quoted_upload(bigint,uuid,text,text) to service_role;
