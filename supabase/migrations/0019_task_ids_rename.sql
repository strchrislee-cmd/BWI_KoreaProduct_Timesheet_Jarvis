-- 2026-11-29 · Task ID = project code + number within the project (ANDO-0003), and renaming a task
-- (also in the Daily Log; merged into a task of the same name). Run once in the Supabase SQL Editor;
-- safe to run again.

-- ── 1) each project's ID code: 2–6 capital letters or digits, unique; admins change it in Mapping ──
alter table public.group_projects add column if not exists id_code text;
do $$ begin
  alter table public.group_projects add constraint group_projects_id_code_format check (id_code ~ '^[A-Z0-9]{2,6}$' and id_code <> 'ETC');
exception when duplicate_object then null; end $$;
create unique index if not exists group_projects_id_code_key on public.group_projects (id_code);

-- the code a project gets by default: the number its name starts with ("2041--…" → 2041), 일반업무 GEN,
-- 회의 MTG, else the first 4 letters / digits of its (English) name ("Andon Jidoka System" → ANDO)
create or replace function public.default_id_code(p_name text, p_kind text, p_system_key text)
returns text language sql immutable set search_path = public as $$
  select case
    when p_system_key = 'general' then 'GEN'
    when p_system_key = 'meeting' then 'MTG'
    when p_name ~ '^\s*[0-9]{2,6}\s*-' then substring(p_name from '^\s*([0-9]{2,6})')
    else coalesce(nullif(left(upper(regexp_replace(
      case when p_kind = 'timelog' then regexp_replace(p_name, '^00\.?\s*Timelog\s*-+\s*', '', 'i') else p_name end,
      '[^A-Za-z0-9]', '', 'g')), 4), ''), 'PRJ')
  end
$$;

-- a code not used yet: the default, else its first 4 characters + 2, 3, … (ANDO → ANDO2)
create or replace function public.unique_id_code(p_base text, p_except uuid default null)
returns text language plpgsql set search_path = public as $$
declare
  base text := case when char_length(p_base) < 2 then rpad(p_base, 2, 'X') else left(p_base, 6) end;
  candidate text := base;
  n integer := 2;
begin
  while candidate = 'ETC' or exists (select 1 from public.group_projects where id_code = candidate and id is distinct from p_except) loop
    candidate := left(base, 4) || n;
    n := n + 1;
  end loop;
  return candidate;
end $$;

-- new projects (master import, admins, …) get their code on the way in
create or replace function public.group_projects_id_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.id_code is null then
    perform pg_advisory_xact_lock(hashtext('group_projects_id_code'));
    new.id_code := public.unique_id_code(public.default_id_code(new.name, new.kind::text, new.system_key));
  end if;
  return new;
end $$;
drop trigger if exists group_projects_id_code on public.group_projects;
create trigger group_projects_id_code before insert on public.group_projects
  for each row execute function public.group_projects_id_code();

-- the projects there already, in the Mapping order
do $$
declare p record;
begin
  for p in select id, name, kind, system_key from public.group_projects where id_code is null order by sort_order, created_at, id loop
    update public.group_projects set id_code = public.unique_id_code(public.default_id_code(p.name, p.kind::text, p.system_key)) where id = p.id;
  end loop;
end $$;

-- ── 2) the number within the project (unmapped tasks share ETC) ──
alter table public.kanban_cards add column if not exists project_no integer;

-- rows there already: in Task ID (task_no) order, after any already numbered
with todo as (
  select id, group_project_id, row_number() over (partition by group_project_id order by task_no, created_at) as rn
  from public.kanban_cards where project_no is null
)
update public.kanban_cards k
set project_no = todo.rn + coalesce((select max(project_no) from public.kanban_cards x where x.group_project_id is not distinct from todo.group_project_id), 0)
from todo where k.id = todo.id;

create unique index if not exists kanban_cards_project_no_key
  on public.kanban_cards (coalesce(group_project_id, '00000000-0000-0000-0000-000000000000'::uuid), project_no);

-- new rows: the next number in their project (everyone's rows count, so it runs as the owner)
create or replace function public.kanban_cards_project_no() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.project_no is null then
    perform pg_advisory_xact_lock(hashtext('kanban_project_no:' || coalesce(new.group_project_id::text, '-')));
    select coalesce(max(project_no), 0) + 1 into new.project_no
    from public.kanban_cards where group_project_id is not distinct from new.group_project_id;
  end if;
  return new;
end $$;
drop trigger if exists kanban_cards_project_no on public.kanban_cards;
create trigger kanban_cards_project_no before insert on public.kanban_cards
  for each row execute function public.kanban_cards_project_no();

-- ── 3) renaming a task: the card row and my Daily Log half hours with the same Project · Type · Task;
--       when that name is already a task of the same Project · Type, the two become one ──
create or replace function public.rename_task(p_card uuid, p_description text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  r public.kanban_cards;
  t public.kanban_cards;
  v text := btrim(coalesce(p_description, ''));
begin
  if v = '' then
    raise exception 'Task 이름을 입력하세요';
  end if;
  if char_length(v) > 500 then
    raise exception 'Task 이름은 500자까지입니다';
  end if;
  select * into r from public.kanban_cards where id = p_card for update;
  if r.id is null or r.user_id <> auth.uid() then
    raise exception 'only your own tasks are renamed' using errcode = '42501';
  end if;
  if btrim(r.description) = v then
    return r.id;
  end if;

  update public.time_slots s set description = v
  where s.user_id = r.user_id and s.kind = 'work'
    and s.group_project_id is not distinct from r.group_project_id
    and (r.group_project_id is not null or btrim(s.label) = btrim(r.label))
    and s.work_type_id is not distinct from r.work_type_id
    and btrim(s.description) = btrim(r.description);

  select * into t from public.kanban_cards k
  where k.user_id = r.user_id and k.id <> r.id
    and k.group_project_id is not distinct from r.group_project_id
    and (r.group_project_id is not null or btrim(k.label) = btrim(r.label))
    and k.work_type_id is not distinct from r.work_type_id
    and btrim(k.description) = v
  limit 1;

  if t.id is null then
    update public.kanban_cards set description = v, updated_at = now() where id = r.id;
    return r.id;
  end if;

  -- merge: its moves and requests go to the task of that name, which is Doing if this one was
  update public.kanban_moves set card_id = t.id where card_id = r.id;
  update public.work_requests set card_id = t.id where card_id = r.id;
  update public.kanban_cards
  set status = case when r.status = 'doing' then 'doing'::public.kanban_status else status end, updated_at = now()
  where id = t.id;
  delete from public.kanban_cards where id = r.id;
  return t.id;
end $$;

revoke all on function public.rename_task(uuid, text) from public, anon;
grant execute on function public.rename_task(uuid, text) to authenticated;
revoke all on function public.unique_id_code(text, uuid) from public, anon;
