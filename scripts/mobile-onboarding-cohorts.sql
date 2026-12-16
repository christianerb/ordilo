-- Read-only weekly cohorts. Use completed seven-day windows only.
-- Native starts only. Later value can occur on any platform.
-- No document contents or account identifiers in the output.
with starts as (
  select user_id, min(occurred_at) as started
  from public.product_events
  where event_name = 'onboarding_started'
    and properties->>'platform' in ('ios', 'android') and user_id is not null
  group by user_id
  having min(occurred_at) <= now() - interval '168 hours'
), progress as (
  select s.user_id, s.started,
    min(e.occurred_at) filter (where e.event_name = 'onboarding_completed') as setup,
    min(e.occurred_at) filter (where e.event_name = 'document_result_viewed') as result,
    min(e.occurred_at) filter (where e.event_name = 'document_confirmed') as saved,
    bool_or(e.event_name in ('app_opened', 'document_confirmed', 'chat_question_sent', 'task_completed')
            and (e.occurred_at at time zone 'Europe/Berlin')::date >
                (s.started at time zone 'Europe/Berlin')::date) as returned,
    bool_or(e.event_name = 'onboarding_step_completed' and e.properties->>'step' = 'family_name'
      and exists (
        select 1 from public.product_events j
        join public.product_events u on u.user_id = j.user_id and u.family_id = j.family_id
        where j.event_name = 'invite_accepted' and j.family_id = e.family_id
          and j.user_id <> s.user_id and j.occurred_at >= e.occurred_at
          and u.event_name in ('document_result_viewed', 'document_confirmed', 'task_completed', 'chat_question_sent')
          and u.occurred_at >= j.occurred_at and u.occurred_at < s.started + interval '168 hours'
      )) as shared_use
  from starts s left join public.product_events e
    on e.user_id = s.user_id and e.occurred_at >= s.started
    and e.occurred_at < s.started + interval '168 hours'
  group by s.user_id, s.started
)
select date_trunc('week', started at time zone 'Europe/Berlin')::date as start_week,
  count(*) as starts, count(setup) as completed_setup, count(result) as viewed_result,
  count(saved) as confirmed_document, count(*) filter (where shared_use) as shared_use,
  count(*) filter (where returned) as returned_on_later_day,
  percentile_cont(0.5) within group (order by result - started) as median_time_to_result,
  percentile_cont(0.5) within group (order by saved - started) as median_time_to_confirmation
from progress group by 1 order by 1 desc;
