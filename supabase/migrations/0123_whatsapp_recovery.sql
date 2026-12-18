-- Wake the normal leased queue after a missed webhook worker or a delayed retry.
-- Reuse wa_claim_job for sequencing, attempt caps and expired payload cleanup.
-- The deadline-sensitive reminder worker keeps its own independent schedule.
select cron.schedule('ordilo-wa-recovery','15 seconds',$job$
  select public.invoke_scheduled_endpoint('/api/whatsapp/recovery','POST')
  where exists (
    select from public.wa_jobs j
    where j.phase in ('inbox','outbox')
      and j.available_at <= now() - interval '3 seconds'
      and (j.research_parent is null or exists (
        select from public.wa_jobs p where p.id=j.research_parent and p.phase in ('sent','dead')
      ))
      and not exists (
        select from public.wa_jobs b where b.subject=j.subject and b.research_parent is null
          and (coalesce(b.batch_id,b.id),b.id)<(coalesce(j.batch_id,j.id),j.id)
          and b.phase in ('inbox','outbox')
      )
  );
$job$);
