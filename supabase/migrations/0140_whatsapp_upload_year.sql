-- Only apply a year constraint when the sender actually specified one.
-- A document's date may precede upload by years, so allow a year in the
-- title or current body as an additional clue unless upload time was explicit.
create or replace function public.wa_upload_year(
  job bigint, claim uuid, target_year integer, sent_only boolean
) returns uuid[] language sql stable security invoker set search_path='' as $$
  select array(
    select d.id from public.wa_jobs j
      join public.channel_connections c on c.id=j.binding
      join public.wa_document_links l on l.binding=j.binding
      join public.documents d on d.id=l.document_id and d.family_id=c.family_id and d.uploaded_by=c.actor_id
    where j.id=job and j.phase='inbox' and target_year between 1900 and 2199
      and public.wa_memory_read(job,claim) is not null
      and d.status<>'failed' and d.document_type is distinct from 'credentials' and d.secret is null
      and coalesce(d.corrections_text,'')=''
      and (extract(year from d.created_at at time zone 'Europe/Berlin')=target_year
        or (not sent_only and (
          d.title ~ ('\m'||target_year::text||'\M') or d.ocr_text ~ ('\m'||target_year::text||'\M'))))
  );
$$;
revoke all on function public.wa_upload_year(bigint,uuid,integer,boolean) from public,anon,authenticated;
grant execute on function public.wa_upload_year(bigint,uuid,integer,boolean) to service_role;
