-- Keep measurements on the short-lived job. There is no separate history of senders.
alter table public.wa_jobs add column if not exists queued_at timestamptz;
alter table public.wa_jobs add column if not exists prepared_at timestamptz;
alter table public.wa_jobs add column if not exists voice_download_ms integer;
alter table public.wa_jobs add column if not exists voice_transcription_ms integer;

create or replace function public.wa_measure_phase()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='INSERT' then
    if new.phase='inbox' and new.batch_id is null and new.file_origin is null then
      new.queued_at:=clock_timestamp();
    end if;
  elsif old.phase='inbox' and new.phase='outbox' then
    new.prepared_at:=clock_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function public.wa_measure_phase() from public,anon,authenticated;
drop trigger if exists wa_phase_metrics on public.wa_jobs;
create trigger wa_phase_metrics before insert or update of phase on public.wa_jobs
  for each row execute function public.wa_measure_phase();

create or replace function public.wa_voice_metrics(job bigint,claim uuid,download_ms integer,transcription_ms integer)
returns void language sql security invoker set search_path='' as $$
  update public.wa_jobs set voice_download_ms=download_ms,voice_transcription_ms=transcription_ms
  where id=job and lease=claim and phase='inbox' and download_ms between 0 and 90000
    and transcription_ms between 0 and 90000;
$$;

create or replace function public.wa_health_metrics()
returns jsonb language sql stable security invoker set search_path='' as $$
  with requests as (
    select phase,voice_download_ms,voice_transcription_ms,
      case when phase='sent' and available_at>=prepared_at then extract(epoch from available_at-queued_at)*1000 end as elapsed,
      case when phase='sent' and available_at>=prepared_at then extract(epoch from available_at-prepared_at)*1000 end as dispatch
    from public.wa_jobs where queued_at>=now()-interval '24 hours' and prepared_at>=queued_at
  )
  select jsonb_build_object(
    'samples',count(elapsed),
    'median',percentile_disc(0.5) within group (order by elapsed),
    'p95',percentile_disc(0.95) within group (order by elapsed),
    'dispatch',percentile_disc(0.5) within group (order by dispatch),
    'voice',count(elapsed) filter(where voice_transcription_ms is not null),
    'fast',count(elapsed) filter(where voice_transcription_ms is not null and elapsed<5000),
    'download',percentile_disc(0.5) within group (order by voice_download_ms) filter(where elapsed is not null),
    'transcription',percentile_disc(0.5) within group (order by voice_transcription_ms) filter(where elapsed is not null)
  ) from requests;
$$;
revoke all on function public.wa_voice_metrics(bigint,uuid,integer,integer),public.wa_health_metrics() from public,anon,authenticated;
grant execute on function public.wa_voice_metrics(bigint,uuid,integer,integer),public.wa_health_metrics() to service_role;
