-- 2026-11-30 · Project mapping: L3s edit like admins — the name, the ID code and the No (order) of every
-- project they can see, the shared (전체) ones included, by double-clicking. Deleting stays as in 0020
-- (L3s: their own organisation's projects; 전체: admins).
-- Run once in the Supabase SQL Editor (after 0020); safe to run again.

-- rename / change the ID code: admins and L3s any project; for one that is not everyone's, also its owner,
-- the people above them and its creator (used by rename_group_project and set_project_id_code, 0020)
create or replace function public.can_edit_project(p_scope text, p_owner uuid, p_creator uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_app_role() = 'l3'
      or public.can_manage_project(p_scope, p_owner, p_creator)
      or (p_scope <> 'all' and p_creator = auth.uid())
$$;

-- the No (order) of projects: admins and L3s. p_updates = [{"id": "…", "sort_order": 3}, …]
create or replace function public.reorder_group_projects(p_updates jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  u jsonb;
begin
  if not (public.is_admin() or public.current_app_role() = 'l3') then
    raise exception 'only admins and L3s change the order (No) of projects' using errcode = '42501';
  end if;
  for u in select value from jsonb_array_elements(coalesce(p_updates, '[]'::jsonb)) loop
    update public.group_projects set sort_order = (u ->> 'sort_order')::integer where id = (u ->> 'id')::uuid;
  end loop;
end $$;

revoke all on function public.reorder_group_projects(jsonb) from public, anon;
grant execute on function public.reorder_group_projects(jsonb) to authenticated;
