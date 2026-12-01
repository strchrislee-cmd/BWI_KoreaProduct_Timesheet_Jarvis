-- 2026-12-01 · Project mapping: admins also delete (= hide, restorable, recorded in the deletion history)
-- the built-in rows (일반업무 · 회의 · Support · 00.Timelog--Leave …). Everyone else's rules stay as in 0020:
-- L3s delete their own organisation's projects that are not everyone's, never a built-in row.
-- Run once in the Supabase SQL Editor (after 0020); safe to run again.

create or replace function public.can_delete_project(p_scope text, p_owner uuid, p_creator uuid, p_system_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or (p_system_key is null and public.current_app_role() = 'l3' and p_scope <> 'all'
          and (public.is_at_or_below(p_owner, auth.uid()) or public.is_at_or_below(p_creator, auth.uid())))
$$;

create or replace function public.remove_group_project(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v public.group_projects%rowtype;
begin
  select * into v from public.group_projects where id = p_id for update;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not public.can_delete_project(v.scope, v.scope_owner, v.created_by, v.system_key) then
    raise exception 'only admins and L3s delete projects (L3: their own organisation''s; a project for everyone and built-in rows: admins)' using errcode = '42501';
  end if;
  if not v.hidden then
    update public.group_projects set hidden = true where id = p_id;
  end if;
  return 'hidden';
end $$;
