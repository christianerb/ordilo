-- Serialize both profile creation and linking, without rewriting legacy rows.
create or replace function public.guard_family_profile_link()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.linked_user_id is null then return new; end if;
  if tg_op = 'UPDATE' and old.linked_user_id = new.linked_user_id
      and old.family_id = new.family_id then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.family_id::text || new.linked_user_id::text, 0));
  if exists (select from public.family_members
      where family_id = new.family_id and linked_user_id = new.linked_user_id and id <> new.id) then
    raise exception 'Du hast schon ein Profil' using errcode = '23505';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_family_profile_link on public.family_members;
create trigger guard_family_profile_link before insert or update of family_id, linked_user_id
  on public.family_members for each row execute function public.guard_family_profile_link();

-- An invitation grants access. Only an explicit choice identifies a profile.
create or replace function public.link_my_family_profile(p_family_id uuid, p_member_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or not public.user_belongs_to_family(p_family_id) then
    raise exception 'Kein Zugriff';
  end if;
  update public.family_members set linked_user_id = auth.uid()
    where id = p_member_id and family_id = p_family_id and linked_user_id is null;
  if not found then raise exception 'Profil nicht verfügbar'; end if;
end;
$$;

-- Lock before assigning. Reuse the existing acceptance checks and notification
-- outbox in the same transaction, including for previously assigned tasks.
create or replace function public.take_family_task(p_task_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare t public.tasks; person_id uuid;
begin
  select * into t from public.tasks where id = p_task_id for update;
  if not found or not public.user_belongs_to_family(t.family_id)
      or t.status <> 'open' or t.confirmed is not true then
    raise exception 'Aufgabe nicht verfügbar';
  end if;
  if t.assigned_to is null then
    select id into person_id from public.family_members
      where family_id = t.family_id and linked_user_id = auth.uid()
      order by created_at, id limit 1 for update;
    if not found then raise exception 'Profil fehlt'; end if;
    update public.tasks set assigned_to = person_id where id = t.id;
  end if;
  perform public.accept_family_task(t.id);
end;
$$;
revoke all on function public.link_my_family_profile(uuid, uuid), public.take_family_task(uuid) from public, anon;
grant execute on function public.link_my_family_profile(uuid, uuid), public.take_family_task(uuid) to authenticated;
