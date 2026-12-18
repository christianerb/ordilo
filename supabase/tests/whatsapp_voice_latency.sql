begin;
do $$
declare j bigint; stats jsonb;
begin
  assert not has_function_privilege('authenticated','public.wa_voice_latency()','execute');
  assert not has_function_privilege('anon','public.wa_voice_latency()','execute');
  assert has_function_privilege('service_role','public.wa_voice_latency()','execute');
  insert into public.wa_jobs(event_key,subject,received_at)
    values('voice-a','sender',now()) returning id into j;
  update public.wa_jobs set phase='sent',voice_transcription_ms=500,
    prepared_at=queued_at+interval '2 seconds',available_at=queued_at+interval '3 seconds' where id=j;
  insert into public.wa_jobs(event_key,subject,received_at)
    values('voice-b','sender',now()) returning id into j;
  update public.wa_jobs set phase='sent',voice_transcription_ms=600,
    prepared_at=queued_at+interval '5 seconds',available_at=queued_at+interval '7 seconds' where id=j;
  insert into public.wa_jobs(event_key,subject,received_at)
    values('text','sender',now()) returning id into j;
  update public.wa_jobs set phase='sent',prepared_at=queued_at,available_at=queued_at where id=j;
  stats:=public.wa_voice_latency();
  assert stats='{"samples":2,"median":3000,"p95":7000,"preparation":2000,"dispatch":1000}'::jsonb;
end $$;
rollback;
