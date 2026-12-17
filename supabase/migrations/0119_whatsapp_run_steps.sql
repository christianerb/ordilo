alter table public.wa_jobs add column if not exists research_step integer not null default 0;

create or replace function public.wa_checkpoint_research(job bigint, claim uuid, completed integer, sealed text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare a jsonb;
begin
  if completed is null or completed not between 1 and 2 or coalesce(length(sealed),0) not between 1 and 32768
    then return false; end if;
  perform 1 from public.wa_jobs where id=job and lease=claim and phase='inbox'
    and research_parent is not null and reserved and research_step=completed-1
    and available_at>clock_timestamp() and received_at>clock_timestamp()-interval '24 hours' for update;
  if not found then return false; end if;
  a:=public.wa_authority(job,claim);
  if a is null or not (a->'scopes' ? 'tasks.read') or not exists(
    select from public.user_consents where user_id=(a->>'actor')::uuid and ai_data_sharing='granted'
  ) then return false; end if;
  update public.wa_jobs set payload=sealed,research_step=completed,attempts=0,lease=null,available_at=now()
    where id=job and lease=claim and available_at>clock_timestamp();
  return found;
end;
$$;
revoke all on function public.wa_checkpoint_research(bigint,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.wa_checkpoint_research(bigint,uuid,integer,text) to service_role;
