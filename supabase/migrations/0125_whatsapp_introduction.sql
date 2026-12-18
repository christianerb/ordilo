-- Remember only that the introduction was sent. No message or consent data.
create table if not exists public.wa_introduced (
  binding uuid primary key references public.channel_connections(id) on delete cascade
);
alter table public.wa_introduced enable row level security;
alter table public.wa_introduced force row level security;
revoke all on public.wa_introduced from public,anon,authenticated;
grant select,insert on public.wa_introduced to service_role;
alter table public.wa_jobs add column if not exists introduction boolean not null default false;

create or replace function public.wa_welcome_outbox(job bigint, claim uuid, content text, sealed text, actor uuid, family uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if public.wa_memory_read(job,claim) is null then return false; end if;
  if not public.wa_agent_outbox(job,claim,content,sealed,actor,family) then return false; end if;
  update public.wa_jobs set introduction=true where id=job and phase='outbox';
  if not found then raise exception 'Missing introduction checkpoint'; end if;
  return true;
end;
$$;
revoke all on function public.wa_welcome_outbox(bigint,uuid,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.wa_welcome_outbox(bigint,uuid,text,text,uuid,uuid) to service_role;

create or replace function public.wa_mark_introduced()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  insert into public.wa_introduced(binding) values(new.binding) on conflict do nothing;
  return null;
end;
$$;
revoke all on function public.wa_mark_introduced() from public,anon,authenticated;
drop trigger if exists wa_mark_introduced on public.wa_jobs;
create trigger wa_mark_introduced after update of phase on public.wa_jobs
  for each row when (new.introduction and new.phase='sent' and new.binding is not null and new.sent_digest is not null)
  execute function public.wa_mark_introduced();
