begin;
do $$
declare j bigint; token uuid:=gen_random_uuid(); stats jsonb;
begin
  if has_function_privilege('authenticated','public.wa_health_metrics()','execute')
    or has_function_privilege('anon','public.wa_voice_metrics(bigint,uuid,integer,integer)','execute')
    then raise exception 'Metrics exposed'; end if;
  insert into public.wa_jobs(event_key,subject,received_at,lease)
    values(repeat('a',64),repeat('b',64),now(),token) returning id into j;
  perform public.wa_voice_metrics(j,token,400,900);
  perform public.wa_voice_metrics(j,gen_random_uuid(),1,1);
  update public.wa_jobs set phase='outbox' where id=j;
  update public.wa_jobs set phase='sent',available_at=queued_at+interval '5 seconds' where id=j;
  stats:=public.wa_health_metrics();
  if stats->>'voice' is distinct from '1' or stats->>'fast' is distinct from '0'
    or stats->>'download' is distinct from '400' or stats->>'transcription' is distinct from '900'
    then raise exception 'Incorrect voice measurement'; end if;
end $$;
rollback;
