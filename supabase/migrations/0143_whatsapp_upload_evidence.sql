-- Exclude already shown sources before ranking. A title can locate an upload
-- but is never evidence for a claim about the document body.
create or replace function public.wa_upload_matches(
  job bigint, claim uuid, needle text, query_vector vector(1536), allowed uuid[], seen uuid[]
) returns table(document_id uuid, excerpt text, score double precision, page_no int,
  pending boolean, source_title text, uploaded_at timestamptz)
language sql stable security invoker set search_path='' as $$
  with eligible as materialized (
    select d.id,d.title,d.created_at,d.status
    from public.wa_jobs j join public.channel_connections c on c.id=j.binding
    join public.wa_document_links l on l.binding=j.binding
    join public.documents d on d.id=l.document_id and d.family_id=c.family_id and d.uploaded_by=c.actor_id
    where j.id=job and j.phase='inbox' and public.wa_memory_read(job,claim) is not null
      and d.status<>'failed' and d.document_type is distinct from 'credentials' and d.secret is null
      and coalesce(d.corrections_text,'')='' and (allowed is null or d.id=any(allowed))
      and not (d.id=any(seen))
  ), matches as materialized (
    select m.* from public.wa_document_matches(job,claim,true,needle,query_vector,
      array(select id from eligible)) with ordinality m
  )
  select h.document_id,h.excerpt,h.score,h.page_no,h.pending,h.title,h.created_at from (
  select m.document_id,m.excerpt,m.score,m.page_no,m.pending,d.title,d.created_at,m.ordinality
    from matches m left join eligible d on d.id=m.document_id
    where m.pending or d.id is not null
  union all
  (select d.id,null::text,1::float8,null::int,false,d.title,d.created_at,null::bigint from eligible d
    where query_vector is null and length(needle) between 3 and 160
      and d.status in ('analyzed','confirmed') and strpos(lower(d.title),lower(needle))>0
      and not exists(select from matches m where m.document_id=d.id)
    order by d.created_at desc,d.id limit 10)
  ) h order by h.ordinality nulls last,h.created_at desc,h.document_id;
$$;
revoke all on function public.wa_upload_matches(bigint,uuid,text,vector,uuid[],uuid[]) from public,anon,authenticated;
grant execute on function public.wa_upload_matches(bigint,uuid,text,vector,uuid[],uuid[]) to service_role;
