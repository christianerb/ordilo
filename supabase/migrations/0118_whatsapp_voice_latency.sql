-- Keep this RPC separate so older dashboards can still use wa_health_metrics.
create or replace function public.wa_voice_latency()
returns jsonb language sql stable security invoker set search_path='' as $$
  with samples as (
    select extract(epoch from available_at-queued_at)*1000 as elapsed,
           extract(epoch from prepared_at-queued_at)*1000 as preparation,
           extract(epoch from available_at-prepared_at)*1000 as dispatch
    from public.wa_jobs
    where queued_at >= now()-interval '24 hours' and phase='sent'
      and voice_transcription_ms is not null and prepared_at>=queued_at and available_at>=prepared_at
      and research_parent is null and file_origin is null and batch_id is null
  )
  select jsonb_build_object(
    'samples',count(*),
    'median',percentile_disc(0.5) within group (order by elapsed),
    'p95',percentile_disc(0.95) within group (order by elapsed),
    'preparation',percentile_disc(0.5) within group (order by preparation),
    'dispatch',percentile_disc(0.5) within group (order by dispatch)
  ) from samples;
$$;
revoke all on function public.wa_voice_latency() from public,anon,authenticated;
grant execute on function public.wa_voice_latency() to service_role;
