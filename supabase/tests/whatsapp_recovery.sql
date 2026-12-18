-- Exercise the installed schedule without making any network request.
begin;
create or replace function public.invoke_scheduled_endpoint(p_path text,p_method text default 'GET')
returns bigint language plpgsql as $$
begin
  assert p_path='/api/whatsapp/recovery' and p_method='POST';
  return 42;
end;
$$;
do $$
declare cmd text; result bigint; event text:=gen_random_uuid()::text;
begin
  select command into strict cmd from cron.job where jobname='ordilo-wa-recovery' and active;
  -- Isolate other runnable fixtures until rollback, even when tests share a database.
  update public.wa_jobs set available_at=now()+interval '1 hour'
    where phase in ('inbox','outbox');
  insert into public.wa_jobs(event_key,subject,phase,received_at,available_at,attempts)
    values(event,event,'outbox',now(),now()+interval '1 minute',1);
  execute cmd into result;
  assert result is null;
  update public.wa_jobs set available_at=now()-interval '10 seconds' where event_key=event;
  execute cmd into result;
  assert result=42;
  assert public.wa_claim_job()->>'event_key'=event;
  execute cmd into result;
  assert result is null;
end;
$$;
rollback;
