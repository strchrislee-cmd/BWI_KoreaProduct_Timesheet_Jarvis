-- 2026-11-30 · Project mapping by organisation. Anyone adds a project and chooses who uses it
-- (적용범위: 나만 · 하위 조직 · 전체); a lower level asks the person above them to open it to their
-- organisation, one step at a time; the people above open their organisation's projects downwards.
-- Only admins and L3s delete (= hide, restorable) projects, and every deletion is kept in a history.
-- Run once in the Supabase SQL Editor; safe to run again.
--
--   scope 'me'     only scope_owner uses it
--   scope 'below'  scope_owner and everyone below them in the Org Chart
--   scope 'all'    everyone (scope_owner null) — every project there already
-- The people above a project's owner (or its creator) can always read it, to read their
-- organisation's logs and to open it further; reading is not the same as having it in your lists.

-- ── 1) who a project is for ──
alter table public.group_projects
  add column if not exists scope text not null default 'all',
  add column if not exists scope_owner uuid references public.profiles (id) on delete set null,
  add column if not exists created_by uuid references public.profiles (id) on delete set null;
alter table public.group_projects alter column created_by set default auth.uid();
do $$ begin
  alter table public.group_projects add constraint group_projects_scope_check check (scope in ('me', 'below', 'all'));
exception when duplicate_object then null; end $$;
create index if not exists group_projects_scope_owner_idx on public.group_projects (scope_owner);
create index if not exists time_slots_group_project_idx on public.time_slots (group_project_id) where group_project_id is not null;
create index if not exists kanban_cards_group_project_idx on public.kanban_cards (group_project_id) where group_project_id is not null;

-- 'all' has no owner; a project the master sheet takes over (manual → master) is everyone's
create or replace function public.group_projects_scope_rules() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.manual and not new.manual then
    new.scope := 'all';
  end if;
  if new.scope = 'all' then
    new.scope_owner := null;
  end if;
  return new;
end $$;
drop trigger if exists group_projects_scope_rules on public.group_projects;
create trigger group_projects_scope_rules before insert or update on public.group_projects
  for each row execute function public.group_projects_scope_rules();

-- ── 2) the Org Chart: is p_person p_anchor or somewhere below them ──
create or replace function public.is_at_or_below(p_person uuid, p_anchor uuid)
returns boolean language sql stable security definer set search_path = public as $$
  with recursive up (id, depth) as (
    select p_person, 0
    union all
    select p.manager_id, u.depth + 1 from public.profiles p join up u on p.id = u.id
     where p.manager_id is not null and u.depth < 50
  )
  select p_person is not null and p_anchor is not null and exists (select 1 from up where id = p_anchor)
$$;

-- who reads a project: everyone ('all'), its owner and creator, the people it is for, the people above
-- its owner or creator, and anyone who can read time, a task or a request that uses it
create or replace function public.can_read_project(p_id uuid, p_scope text, p_owner uuid, p_creator uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if p_scope = 'all' or public.is_admin() then return true; end if;
  if me is null then return false; end if;
  if p_owner = me or p_creator = me then return true; end if;
  if p_scope = 'below' and public.is_at_or_below(me, p_owner) then return true; end if;
  if public.is_at_or_below(p_owner, me) or public.is_at_or_below(p_creator, me) then return true; end if;
  return exists (select 1 from public.time_slots s where s.group_project_id = p_id and s.user_id in (select public.visible_user_ids()))
      or exists (select 1 from public.kanban_cards k where k.group_project_id = p_id and k.user_id in (select public.visible_user_ids()))
      or exists (select 1 from public.work_requests r where r.group_project_id = p_id and (r.from_id = me or r.to_id = me));
end $$;

-- who changes who a project is for (and asks to open it further): admins; for a project that is not
-- everyone's, its owner and the people above them (the creator, while it has no owner)
create or replace function public.can_manage_project(p_scope text, p_owner uuid, p_creator uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or (p_scope <> 'all' and auth.uid() is not null
          and (public.is_at_or_below(p_owner, auth.uid()) or (p_owner is null and p_creator = auth.uid())))
$$;

-- who deletes (hides) a project: admins; L3s the projects of their own organisation (owned or made by
-- them or someone below them) that are not everyone's. Built-in rows never.
create or replace function public.can_delete_project(p_scope text, p_owner uuid, p_creator uuid, p_system_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_system_key is null and (
    public.is_admin()
    or (public.current_app_role() = 'l3' and p_scope <> 'all'
        and (public.is_at_or_below(p_owner, auth.uid()) or public.is_at_or_below(p_creator, auth.uid()))))
$$;

drop policy if exists group_projects_select on public.group_projects;
create policy group_projects_select on public.group_projects for select to authenticated
  using (public.can_read_project(id, scope, scope_owner, created_by));

-- ── 3) deletion history: who deleted (hid) which project when, and who restored it ──
create table if not exists public.project_deletions (
  id uuid primary key default gen_random_uuid(),
  group_project_id uuid references public.group_projects (id) on delete set null,
  name text not null,
  id_code text,
  kind public.project_kind,
  scope text not null default 'all',
  scope_owner uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  deleted_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz not null default now(),
  restored_by uuid references public.profiles (id) on delete set null,
  restored_at timestamptz
);
create index if not exists project_deletions_project_idx on public.project_deletions (group_project_id, deleted_at desc);

-- written by a trigger, so every way of hiding a project is recorded (the app, a loaded list file)
create or replace function public.group_projects_log_hidden() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not old.hidden and new.hidden then
    insert into public.project_deletions (group_project_id, name, id_code, kind, scope, scope_owner, created_by, deleted_by)
    values (new.id, new.name, new.id_code, new.kind, new.scope, new.scope_owner, new.created_by, auth.uid());
  elsif old.hidden and not new.hidden then
    update public.project_deletions set restored_by = auth.uid(), restored_at = now()
     where id = (select d.id from public.project_deletions d
                  where d.group_project_id = new.id and d.restored_at is null
                  order by d.deleted_at desc limit 1);
  end if;
  return null;
end $$;
drop trigger if exists group_projects_log_hidden on public.group_projects;
create trigger group_projects_log_hidden after update of hidden on public.group_projects
  for each row execute function public.group_projects_log_hidden();

alter table public.project_deletions enable row level security;
-- admins see all of it; an L3 the deletions in their own organisation (and their own)
drop policy if exists project_deletions_select on public.project_deletions;
create policy project_deletions_select on public.project_deletions for select to authenticated
  using (
    public.is_admin()
    or (public.current_app_role() = 'l3'
        and (deleted_by = auth.uid()
             or (scope <> 'all' and (public.is_at_or_below(scope_owner, auth.uid()) or public.is_at_or_below(created_by, auth.uid())))))
  );
revoke all on public.project_deletions from anon;
revoke insert, update, delete on public.project_deletions from authenticated;
grant select on public.project_deletions to authenticated;
grant select, insert, update, delete on public.project_deletions to service_role;

-- ── 4) asking the person above to open a project to their organisation ──
create table if not exists public.project_share_requests (
  id uuid primary key default gen_random_uuid(),
  group_project_id uuid not null references public.group_projects (id) on delete cascade,
  requested_by uuid not null references public.profiles (id) on delete cascade,
  -- the requester's manager when asked; null: the admins (nobody above, or that person left)
  approver_id uuid references public.profiles (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  result_scope text check (result_scope in ('below', 'all')),
  decided_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index if not exists project_share_requests_one_pending on public.project_share_requests (group_project_id) where status = 'pending';
create index if not exists project_share_requests_approver_idx on public.project_share_requests (approver_id, status);

alter table public.project_share_requests enable row level security;
drop policy if exists project_share_requests_select on public.project_share_requests;
create policy project_share_requests_select on public.project_share_requests for select to authenticated
  using (requested_by = auth.uid() or approver_id = auth.uid() or public.is_admin());
revoke all on public.project_share_requests from anon;
revoke insert, update, delete on public.project_share_requests from authenticated;
grant select on public.project_share_requests to authenticated;
grant select, insert, update, delete on public.project_share_requests to service_role;

-- ── 5) the actions (the table itself stays admin-only for direct writes) ──

-- anyone adds a project; 전체 (everyone) only admins and L3s. Same duplicate rules as before.
drop function if exists public.add_group_project(text, text, public.project_kind);
create or replace function public.add_group_project(p_name text, p_code text, p_kind public.project_kind, p_scope text default 'all')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_role text := public.current_app_role()::text;
  v public.group_projects%rowtype;
  v_id uuid;
begin
  if auth.uid() is null or v_role is null then
    raise exception 'sign in to add projects' using errcode = '42501';
  end if;
  if coalesce(p_scope, '') not in ('me', 'below', 'all') then
    raise exception 'scope is me, below or all' using errcode = '22023';
  end if;
  if p_scope = 'all' and v_role not in ('admin', 'l3') then
    raise exception 'only admins and L3s add a project for everyone (전체); choose 나만 or 하위 조직' using errcode = '42501';
  end if;
  if v_name = '' then
    raise exception 'project name is required' using errcode = '22023';
  end if;
  select * into v from public.group_projects where name_key = public.project_name_key(v_name) limit 1;
  if found then
    if v.hidden then
      raise exception '삭제된 항목에 같은 이름이 있습니다: % (admin·L3가 되돌릴 수 있습니다)', v_name using errcode = '23505';
    elsif public.can_read_project(v.id, v.scope, v.scope_owner, v.created_by) then
      raise exception '이미 있는 프로젝트입니다: %', v_name using errcode = '23505';
    end if;
    raise exception '같은 이름의 프로젝트가 다른 조직에 있습니다: % (다른 이름을 쓰거나 그 조직에 공개를 부탁하세요)', v_name using errcode = '23505';
  end if;
  insert into public.group_projects (name, code, kind, manual, sort_order, scope, scope_owner, created_by)
  values (v_name, nullif(btrim(coalesce(p_code, '')), ''), p_kind, true,
          coalesce((select max(sort_order) from public.group_projects where kind = p_kind), 0) + 1,
          p_scope, case when p_scope = 'all' then null else auth.uid() end, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- change who a project is for: 나만 / 하위 조직 become yours (the people above a project take it up to
-- their organisation this way); 전체 only admins and L3s
create or replace function public.set_project_scope(p_id uuid, p_scope text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.group_projects%rowtype;
begin
  select * into v from public.group_projects where id = p_id for update;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if coalesce(p_scope, '') not in ('me', 'below', 'all') then
    raise exception 'scope is me, below or all' using errcode = '22023';
  end if;
  if not public.can_manage_project(v.scope, v.scope_owner, v.created_by) then
    raise exception 'only the project''s owner, the people above them and admins change who uses it' using errcode = '42501';
  end if;
  if p_scope = 'all' and coalesce(public.current_app_role()::text, '') not in ('admin', 'l3') then
    raise exception 'only admins and L3s open a project to everyone; ask the person above you' using errcode = '42501';
  end if;
  update public.group_projects
     set scope = p_scope, scope_owner = case when p_scope = 'all' then null else auth.uid() end
   where id = p_id;
  if p_scope = 'all' then
    update public.project_share_requests
       set status = 'approved', result_scope = 'all', decided_by = auth.uid(), decided_at = now()
     where group_project_id = p_id and status = 'pending';
  end if;
end $$;

-- ask your manager (no manager: the admins) to open the project to their organisation
create or replace function public.request_project_share(p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v public.group_projects%rowtype;
  v_req uuid;
begin
  select * into v from public.group_projects where id = p_id;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if v.scope = 'all' then
    raise exception 'this project is already for everyone' using errcode = '22023';
  end if;
  if v.hidden then
    raise exception 'this project was deleted' using errcode = '22023';
  end if;
  if not public.can_manage_project(v.scope, v.scope_owner, v.created_by) then
    raise exception 'only the project''s owner and the people above them ask to open it' using errcode = '42501';
  end if;
  if coalesce(public.current_app_role()::text, '') in ('admin', 'l3') then
    raise exception 'admins and L3s open it themselves (적용범위 → 전체)' using errcode = '22023';
  end if;
  begin
    insert into public.project_share_requests (group_project_id, requested_by, approver_id)
    values (p_id, auth.uid(), (select manager_id from public.profiles where id = auth.uid()))
    returning id into v_req;
  exception when unique_violation then
    raise exception '이미 공개를 요청했습니다 (답을 기다리는 중)' using errcode = '23505';
  end;
  return v_req;
end $$;

-- the person asked (or an admin) answers: open it to their organisation (below), or to everyone
-- (admins and L3s), or say no
create or replace function public.decide_project_share(p_id uuid, p_approve boolean, p_all boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.project_share_requests%rowtype;
begin
  select * into r from public.project_share_requests where id = p_id for update;
  if not found or not (r.approver_id = auth.uid() or public.is_admin()) then
    raise exception 'only the person who was asked (or an admin) answers this request' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'this request has already been answered' using errcode = '22023';
  end if;
  if p_approve and p_all and coalesce(public.current_app_role()::text, '') not in ('admin', 'l3') then
    raise exception 'only admins and L3s open a project to everyone' using errcode = '42501';
  end if;
  if p_approve then
    update public.group_projects
       set scope = case when p_all then 'all' else 'below' end,
           scope_owner = case when p_all then null else auth.uid() end
     where id = r.group_project_id and scope <> 'all';
  end if;
  update public.project_share_requests
     set status = case when p_approve then 'approved' else 'denied' end,
         result_scope = case when not p_approve then null when p_all then 'all' else 'below' end,
         decided_by = auth.uid(), decided_at = now()
   where id = p_id;
end $$;

-- delete = hide (restorable; logs keep their project); admins, and L3s in their own organisation
create or replace function public.remove_group_project(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v public.group_projects%rowtype;
begin
  select * into v from public.group_projects where id = p_id for update;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if v.system_key is not null then
    raise exception 'built-in rows cannot be removed' using errcode = '42501';
  end if;
  if not public.can_delete_project(v.scope, v.scope_owner, v.created_by, v.system_key) then
    raise exception 'only admins and L3s delete projects (L3: their own organisation''s; a project for everyone: admins)' using errcode = '42501';
  end if;
  if not v.hidden then
    update public.group_projects set hidden = true where id = p_id;
  end if;
  return 'hidden';
end $$;

create or replace function public.restore_group_project(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.group_projects%rowtype;
begin
  select * into v from public.group_projects where id = p_id for update;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not public.can_delete_project(v.scope, v.scope_owner, v.created_by, v.system_key) then
    raise exception 'only admins and L3s restore projects' using errcode = '42501';
  end if;
  if v.hidden then
    update public.group_projects set hidden = false where id = p_id;
  end if;
end $$;

-- rename / change the ID code: admins any project; for one that is not everyone's, also its owner,
-- the people above them and its creator
create or replace function public.can_edit_project(p_scope text, p_owner uuid, p_creator uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_manage_project(p_scope, p_owner, p_creator)
      or (p_scope <> 'all' and p_creator = auth.uid())
$$;

create or replace function public.rename_group_project(p_id uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.group_projects%rowtype;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  select * into v from public.group_projects where id = p_id for update;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not public.can_edit_project(v.scope, v.scope_owner, v.created_by) then
    raise exception 'only admins (and, for a project that is not everyone''s, its owner, the people above them and its creator) rename it' using errcode = '42501';
  end if;
  if v_name = '' then
    raise exception 'project name is required' using errcode = '22023';
  end if;
  if exists (select 1 from public.group_projects where name_key = public.project_name_key(v_name) and id <> p_id) then
    raise exception '이미 있는 프로젝트입니다: %', v_name using errcode = '23505';
  end if;
  update public.group_projects set name = v_name where id = p_id;
end $$;

create or replace function public.set_project_id_code(p_id uuid, p_code text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.group_projects%rowtype;
begin
  select * into v from public.group_projects where id = p_id for update;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not public.can_edit_project(v.scope, v.scope_owner, v.created_by) then
    raise exception 'only admins (and, for a project that is not everyone''s, its owner, the people above them and its creator) change its ID code' using errcode = '42501';
  end if;
  update public.group_projects set id_code = upper(btrim(coalesce(p_code, ''))) where id = p_id;
end $$;

revoke all on function public.is_at_or_below(uuid, uuid) from public, anon;
revoke all on function public.can_read_project(uuid, text, uuid, uuid) from public, anon;
revoke all on function public.can_manage_project(text, uuid, uuid) from public, anon;
revoke all on function public.can_delete_project(text, uuid, uuid, text) from public, anon;
revoke all on function public.can_edit_project(text, uuid, uuid) from public, anon;
revoke all on function public.add_group_project(text, text, public.project_kind, text) from public, anon;
revoke all on function public.set_project_scope(uuid, text) from public, anon;
revoke all on function public.request_project_share(uuid) from public, anon;
revoke all on function public.decide_project_share(uuid, boolean, boolean) from public, anon;
revoke all on function public.remove_group_project(uuid) from public, anon;
revoke all on function public.restore_group_project(uuid) from public, anon;
revoke all on function public.rename_group_project(uuid, text) from public, anon;
revoke all on function public.set_project_id_code(uuid, text) from public, anon;
grant execute on function public.is_at_or_below(uuid, uuid) to authenticated, service_role;
grant execute on function public.can_read_project(uuid, text, uuid, uuid) to authenticated, service_role;
grant execute on function public.can_manage_project(text, uuid, uuid) to authenticated, service_role;
grant execute on function public.can_delete_project(text, uuid, uuid, text) to authenticated, service_role;
grant execute on function public.can_edit_project(text, uuid, uuid) to authenticated, service_role;
grant execute on function public.add_group_project(text, text, public.project_kind, text) to authenticated;
grant execute on function public.set_project_scope(uuid, text) to authenticated;
grant execute on function public.request_project_share(uuid) to authenticated;
grant execute on function public.decide_project_share(uuid, boolean, boolean) to authenticated;
grant execute on function public.remove_group_project(uuid) to authenticated;
grant execute on function public.restore_group_project(uuid) to authenticated;
grant execute on function public.rename_group_project(uuid, text) to authenticated;
grant execute on function public.set_project_id_code(uuid, text) to authenticated;
