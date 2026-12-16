-- One encrypted document per binding. No transcripts or plaintext notes.
create table if not exists public.wa_memory (
  binding uuid primary key references public.channel_connections(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  sealed text not null check(length(sealed) between 1 and 8192)
);
alter table public.wa_memory enable row level security;
alter table public.wa_memory force row level security;
revoke all on public.wa_memory from public,anon,authenticated;
grant select,insert,update,delete on public.wa_memory to service_role;

create or replace function public.wa_memory_read(job bigint,claim uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('revision',m.revision,'sealed',m.sealed)
  from public.wa_jobs j join public.channel_connections c on c.id=j.binding
  join public.user_consents u on u.user_id=c.actor_id and u.ai_data_sharing='granted'
  left join public.wa_memory m on m.binding=c.id
  where j.id=job and j.phase in ('inbox','outbox') and 'tasks.read'=any(j.grants)
    and public.wa_authority(job,claim) is not null;
$$;

create or replace function public.wa_memory_save(job bigint,claim uuid,expected uuid,sealed_value text,content text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare b uuid; snapshot jsonb;
begin
  -- Serialize even the first write and keep revocation ordered with this edit.
  select c.id into b from public.wa_jobs j join public.channel_connections c on c.id=j.binding
    join public.user_consents u on u.user_id=c.actor_id
    join public.family_memberships f on f.user_id=c.actor_id and f.family_id=c.family_id
    where j.id=job and j.lease=claim and j.phase='inbox'
    for update of j,c for share of u,f;
  if not found or content is null then return false; end if;
  snapshot:=public.wa_memory_read(job,claim);
  if snapshot is null or (snapshot->>'revision')::uuid is distinct from expected then return false; end if;
  if sealed_value is null then
    delete from public.wa_memory where binding=b;
  else
    insert into public.wa_memory(binding,sealed) values(b,sealed_value)
      on conflict(binding) do update set sealed=excluded.sealed,revision=excluded.revision;
  end if;
  if not public.wa_finish(job,claim,'outbox',content) then raise exception 'Lost claim'; end if;
  return true;
end;
$$;
revoke all on function public.wa_memory_read(bigint,uuid),public.wa_memory_save(bigint,uuid,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.wa_memory_read(bigint,uuid),public.wa_memory_save(bigint,uuid,uuid,text,text)
  to service_role;

create or replace function public.wa_erase_memory()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='channel_connections' then
    delete from public.wa_memory where binding=old.id;
  elsif tg_table_name='family_memberships' then
    if tg_op='UPDATE' and (old.role,old.user_id,old.family_id)
        is not distinct from (new.role,new.user_id,new.family_id) then return null; end if;
    delete from public.wa_memory m using public.channel_connections c
      where c.id=m.binding and c.actor_id=old.user_id and c.family_id=old.family_id;
  else
    delete from public.wa_memory m using public.channel_connections c
      where c.id=m.binding and c.actor_id=old.user_id;
  end if;
  return null;
end;
$$;
revoke all on function public.wa_erase_memory() from public,anon,authenticated;
drop trigger if exists wa_reset_binding_memory on public.channel_connections;
create trigger wa_reset_binding_memory after update on public.channel_connections for each row
  when ((old.actor_id,old.family_id,old.grants,old.subject_digest,old.revoked_at,old.activated_at)
    is distinct from (new.actor_id,new.family_id,new.grants,new.subject_digest,new.revoked_at,new.activated_at))
  execute function public.wa_erase_memory();
drop trigger if exists wa_reset_member_memory on public.family_memberships;
create trigger wa_reset_member_memory after update of role,user_id,family_id or delete on public.family_memberships
  for each row execute function public.wa_erase_memory();
drop trigger if exists wa_reset_consent_memory on public.user_consents;
create trigger wa_reset_consent_memory after update on public.user_consents for each row
  when (old.ai_data_sharing is distinct from new.ai_data_sharing or old.user_id is distinct from new.user_id)
  execute function public.wa_erase_memory();
drop trigger if exists wa_delete_consent_memory on public.user_consents;
create trigger wa_delete_consent_memory after delete on public.user_consents for each row execute function public.wa_erase_memory();
