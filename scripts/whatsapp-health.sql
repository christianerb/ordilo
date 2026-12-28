-- Read-only production check. Never include request bodies or user identifiers.
select (select max(version) from supabase_migrations.schema_migrations) as migration,
  (select jsonb_object_agg(j.jobname, jsonb_build_object(
    'active', j.active, 'schedule', j.schedule, 'last_run', r.start_time, 'status', r.status))
   from cron.job j left join lateral (
     select status, start_time from cron.job_run_details
     where jobid = j.jobid order by runid desc limit 1
   ) r on true where j.jobname like 'ordilo-wa-%') as schedules,
  count(*) filter (where phase = 'sent') as sent_24h,
  count(*) filter (where phase = 'dead') as dead_24h,
  count(*) filter (where phase in ('inbox','outbox') and available_at < now() - interval '5 minutes') as overdue_24h
from public.wa_jobs where received_at >= now() - interval '24 hours';
