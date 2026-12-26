-- A year explicitly requested in the shared archive is a hard constraint.
-- Rank only authorized confirmed documents, independently of the uploader.
create or replace function public.wa_archive_year(
  job bigint, claim uuid, target_year integer, sent_only boolean, allowed uuid[]
) returns uuid[] language sql stable security invoker set search_path='' as $$
  select array(
    select d.id from public.wa_jobs j
      join public.channel_connections c on c.id=j.binding
      join public.documents d on d.family_id=c.family_id
    where j.id=job and j.phase='inbox' and target_year between 1900 and 2199
      and public.wa_memory_read(job,claim) is not null
      and d.status='confirmed' and d.document_type<>'credentials' and d.secret is null
      and (allowed is null or d.id=any(allowed))
      and (extract(year from d.created_at at time zone 'Europe/Berlin')=target_year
        or (not sent_only and (
          d.title ~ ('\m'||target_year::text||'\M') or
          coalesce(nullif(btrim(d.corrections_text),''),d.ocr_text) ~ ('\m'||target_year::text||'\M'))))
    order by d.created_at desc,d.id
  );
$$;
revoke all on function public.wa_archive_year(bigint,uuid,integer,boolean,uuid[]) from public,anon,authenticated;
grant execute on function public.wa_archive_year(bigint,uuid,integer,boolean,uuid[]) to service_role;
