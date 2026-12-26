-- A search runs against the document store, independent of chat retention.
-- Recover only still-authorized legacy uploads with unambiguous provenance.
insert into public.wa_document_links(document_id,binding)
select distinct d.id,c.id
from public.wa_jobs j
join public.channel_connections c on c.id=j.binding and c.subject_digest=j.subject and c.grants=j.grants
join public.documents d on d.id=j.file_ref and d.family_id=c.family_id and d.uploaded_by=c.actor_id
join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
where j.phase='sent' and j.sent_digest is not null and c.revoked_at is null and c.activated_at is not null
  and 'tasks.read'=any(c.grants) and left(d.upload_key,3)='wa_'
on conflict do nothing;

alter table public.wa_jobs add column if not exists file_result boolean not null default false;

-- Match the lossless OCR noise removal used by cleanOcrForEmbedding.
-- Work only on current page text. A similar vector alone is never evidence.
create or replace function public.wa_chunk_present(body text, snippet text)
returns boolean language sql immutable strict security invoker set search_path='' as $$
  select length(snippet)>0 and case when strpos(body,snippet)>0 then true else
    strpos(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
      body,'^!\[[^]]*\]\([^)]*\)$','','gn'),
      '^[a-z][a-z\s]{2,40}icon\s*$','','gin'),
      '^\{?\d*\}?-{10,}\s*$','','gn'),E'\n{3,}',E'\n\n','g'),snippet)>0 end
$$;
revoke all on function public.wa_chunk_present(text,text) from public,anon,authenticated;
grant execute on function public.wa_chunk_present(text,text) to service_role;

-- "Meine Dateien" is scoped to the sender's uploads on this connection.
-- Family archive callers must opt into family mode and pass their allowlist.
create or replace function public.wa_document_matches(
  job bigint, claim uuid, personal boolean, needle text, query_vector vector(1536), allowed uuid[]
) returns table(document_id uuid, excerpt text, score double precision, page_no int, pending boolean)
language sql stable security invoker set search_path=public,extensions,pg_temp as $$
  with permitted as materialized (
    select d.id,d.ocr_text,d.status,d.created_at
    from public.wa_jobs j
    join public.channel_connections c on c.id=j.binding
    join public.documents d on d.family_id=c.family_id
    where j.id=job and j.phase='inbox' and public.wa_memory_read(job,claim) is not null
      and d.document_type is distinct from 'credentials' and d.secret is null
      and (allowed is null or d.id=any(allowed))
      and case when personal is true then d.uploaded_by=c.actor_id and d.status<>'failed'
        and coalesce(d.corrections_text,'')='' and exists (
          select from public.wa_document_links l where l.binding=j.binding and l.document_id=d.id)
        else personal is false and d.status='confirmed' end
  ), literal as (
    select d.id,coalesce(p.body,d.ocr_text) body,p.page_number,d.created_at
    from permitted d
    left join lateral (
      select dp.ocr_markdown body,dp.page_number from public.document_pages dp
      where dp.document_id=d.id and strpos(lower(dp.ocr_markdown),lower(needle))>0
      order by dp.page_number limit 1
    ) p on true
    where query_vector is null and personal and length(needle) between 3 and 160
      and d.status in ('analyzed','confirmed') and (p.body is not null or strpos(lower(d.ocr_text),lower(needle))>0)
    order by d.created_at desc,d.id limit 10
  ), semantic as (
    select distinct on (d.id) d.id,e.chunk_text,1-(e.embedding <=> query_vector) similarity,p.page_number
    from permitted d join public.document_embeddings e on e.document_id=d.id
    join public.wa_jobs j on j.id=job
    join public.channel_connections c on c.id=j.binding and c.family_id=e.family_id
    left join lateral (
      select dp.page_number from public.document_pages dp
      where dp.document_id=d.id and public.wa_chunk_present(dp.ocr_markdown,e.chunk_text)
      order by dp.page_number limit 1
    ) p on true
    where query_vector is not null and d.status='confirmed' and e.embedding is not null
      and coalesce(e.metadata_json->>'chunk_type','chunk')='chunk'
      and 1-(e.embedding <=> query_vector)>=0.35
      -- A stale embedding must never supply a quote or a generated question.
      and (p.page_number is not null or public.wa_chunk_present(d.ocr_text,e.chunk_text))
    order by d.id,e.embedding <=> query_vector,e.id
  )
  select * from (
    (select l.id,substr(l.body,greatest(1,strpos(lower(l.body),lower(needle))-1000),2400),1::float8,l.page_number,false
      from literal l order by l.created_at desc,l.id)
    union all
    (select s.id,s.chunk_text,s.similarity,s.page_number,false from semantic s
      order by s.similarity desc,s.id limit 10)
    union all
    select null::uuid,null::text,null::float8,null::int,true where query_vector is null and personal
      and exists(select from permitted d where d.status not in ('analyzed','confirmed'))
  ) hits;
$$;

-- Mint a fresh, short-lived reply target. Never retain old conversation jobs.
create or replace function public.wa_open_upload(job bigint,claim uuid,doc uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.wa_jobs j set file_ref=doc,file_result=true
    from public.wa_document_links l join public.channel_connections c on c.id=l.binding
    join public.documents d on d.id=l.document_id and d.uploaded_by=c.actor_id and d.family_id=c.family_id
    where j.id=job and j.binding=c.id and d.id=doc and j.phase='inbox'
      and public.wa_memory_read(job,claim) is not null and d.status in ('analyzed','confirmed')
      and d.document_type is distinct from 'credentials' and d.secret is null and coalesce(d.corrections_text,'')='';
  return found;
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
      and d.secret is null and (not s.file_result or (
        d.status in ('confirmed','analyzed') and d.document_type is distinct from 'credentials'
        and coalesce(d.corrections_text,'')='' and exists (
          select from public.wa_document_links l where l.document_id=d.id and l.binding=c.id)))
      and (s.id=j.id or (s.id<j.id and s.phase='sent' and s.sent_digest is not null
        and (j.phase='inbox' or (j.file_origin=s.id and d.status in ('confirmed','analyzed')
          and d.document_type is distinct from 'credentials' and coalesce(d.corrections_text,'')=''))))
  );
$$;

revoke all on function public.wa_document_matches(bigint,uuid,boolean,text,vector,uuid[]),
  public.wa_open_upload(bigint,uuid,uuid) from public,anon,authenticated;
grant execute on function public.wa_document_matches(bigint,uuid,boolean,text,vector,uuid[]),
  public.wa_open_upload(bigint,uuid,uuid) to service_role;
