-- 0037 (2026-12-06)
-- 공지 읽음 확인: the author of a 공지사항 post, admins and L3s see who has read it and who has not, and can
--   "다시 알림" — the post pops up again (for 7 days) for the people who have not read it.
-- 연차 자동 발생: admins and L3s put a person's 입사일 (hire date) in the Org Chart; the app works out the annual
--   leave of the current leave year from it (근로기준법 60조). A remaining leave put in by hand stays, and counts while
--   its day is inside the current leave year.
-- Gantt Planner: team plan events (a bar from a day to a day, or a one-day milestone) — big milestones such as the
--   head office's Wrike schedule. Everyone reads them and adds them; the one who added it, admins and L3s change or
--   delete it. Assignees: chosen people, or nobody = the whole team.
-- Run once (after 0036); safe to run again.

-- ── 공지 읽음 확인 ─────────────────────────────────────────────────────────────
alter table public.board_posts add column if not exists renotified_at timestamptz;

-- an edit keeps the author, the time it was written, the pin (set_board_pin's) and 다시 알림 (renotify_board_post's)
create or replace function public.board_posts_keep() returns trigger language plpgsql as $$
begin
  new.author_id := old.author_id;
  new.created_at := old.created_at;
  if current_setting('board.renotify', true) is distinct from 'on' then
    new.renotified_at := old.renotified_at;
  end if;
  if current_setting('board.pinning', true) is distinct from 'on' and current_setting('board.renotify', true) is distinct from 'on' then
    new.pinned := old.pinned;
    new.updated_at := now();
  end if;
  return new;
end $$;

-- who may see the reads of a post and ask again: a 공지사항 post's author, admins, L3s
create or replace function public.can_check_board_reads(p_post uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.board_posts p
                  where p.id = p_post and '공지사항' = any (p.tags)
                    and (p.author_id = auth.uid() or public.is_admin() or public.current_app_role() = 'l3'))
$$;

-- the people who have opened the post, and when
create or replace function public.board_post_reads(p_post uuid)
returns table (user_id uuid, read_at timestamptz) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_check_board_reads(p_post) then
    raise exception 'only the author, admins and L3s see who has read a notice' using errcode = '42501';
  end if;
  return query select r.user_id, r.read_at from public.board_reads r where r.post_id = p_post order by r.read_at;
end $$;

-- 다시 알림: the notice pops up again for those who have not read it
create or replace function public.renotify_board_post(p_post uuid)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  v_at timestamptz := now();
begin
  if not public.can_check_board_reads(p_post) then
    raise exception 'only the author, admins and L3s send a notice again' using errcode = '42501';
  end if;
  perform set_config('board.renotify', 'on', true);
  update public.board_posts set renotified_at = v_at where id = p_post;
  perform set_config('board.renotify', 'off', true);
  return v_at;
end $$;

revoke all on function public.can_check_board_reads(uuid), public.board_post_reads(uuid), public.renotify_board_post(uuid) from public, anon;
grant execute on function public.can_check_board_reads(uuid), public.board_post_reads(uuid), public.renotify_board_post(uuid) to authenticated;

-- ── 연차 자동 발생 ─────────────────────────────────────────────────────────────
alter table public.leave_balances add column if not exists hire_date date;
alter table public.leave_balances alter column base_date drop not null;
alter table public.leave_balances alter column base_days drop not null;
alter table public.leave_balances drop constraint if exists leave_balances_base_pair;
alter table public.leave_balances add constraint leave_balances_base_pair check ((base_date is null) = (base_days is null));
alter table public.leave_balances drop constraint if exists leave_balances_has_value;
alter table public.leave_balances add constraint leave_balances_has_value check (base_date is not null or hire_date is not null);

-- admins and L3s set (or with p_days null clear) someone's remaining leave; the hire date stays
create or replace function public.set_leave_balance(p_user uuid, p_date date, p_days numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.current_app_role() = 'l3') then
    raise exception 'only admins and L3s set remaining leave' using errcode = '42501';
  end if;
  if p_days is null then
    delete from public.leave_balances where user_id = p_user and hire_date is null;
    update public.leave_balances set base_date = null, base_days = null, updated_by = auth.uid(), updated_at = now() where user_id = p_user;
    return;
  end if;
  if p_date is null then
    raise exception '기준일을 넣어 주세요' using errcode = '22023';
  end if;
  insert into public.leave_balances (user_id, base_date, base_days, updated_by, updated_at)
  values (p_user, p_date, p_days, auth.uid(), now())
  on conflict (user_id) do update set base_date = excluded.base_date, base_days = excluded.base_days, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- admins and L3s set (or with null clear) someone's hire date; a remaining leave put in by hand stays
create or replace function public.set_hire_date(p_user uuid, p_hire date)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.current_app_role() = 'l3') then
    raise exception 'only admins and L3s set the hire date' using errcode = '42501';
  end if;
  if p_hire is null then
    delete from public.leave_balances where user_id = p_user and base_date is null;
    update public.leave_balances set hire_date = null, updated_by = auth.uid(), updated_at = now() where user_id = p_user;
    return;
  end if;
  if p_hire > current_date + 366 then
    raise exception '입사일이 너무 먼 미래입니다' using errcode = '22023';
  end if;
  insert into public.leave_balances (user_id, hire_date, updated_by, updated_at)
  values (p_user, p_hire, auth.uid(), now())
  on conflict (user_id) do update set hire_date = excluded.hire_date, updated_by = excluded.updated_by, updated_at = now();
end $$;

revoke all on function public.set_hire_date(uuid, date) from public, anon;
grant execute on function public.set_hire_date(uuid, date) to authenticated;

-- ── Gantt Planner ─────────────────────────────────────────────────────────────
create table if not exists public.plan_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  -- 'bar': from start_date to end_date; 'milestone': one day (start_date = end_date)
  kind text not null default 'bar',
  start_date date not null,
  end_date date not null,
  -- 중요: shown on Home (다가오는 일정)
  important boolean not null default false,
  -- the people it is for; empty = the whole team
  assignees uuid[] not null default '{}',
  group_project_id uuid references public.group_projects (id) on delete set null,
  note text not null default '',
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(btrim(title)) between 1 and 200),
  check (kind in ('bar', 'milestone')),
  check (end_date >= start_date),
  check (kind = 'bar' or end_date = start_date),
  check (end_date - start_date <= 3660),
  check (cardinality(assignees) <= 100),
  check (char_length(note) <= 2000)
);
create index if not exists plan_events_dates on public.plan_events (end_date, start_date);

alter table public.plan_events enable row level security;
drop policy if exists plan_events_select on public.plan_events;
create policy plan_events_select on public.plan_events for select to authenticated using (true);
drop policy if exists plan_events_insert on public.plan_events;
create policy plan_events_insert on public.plan_events for insert to authenticated with check (created_by = auth.uid());
drop policy if exists plan_events_update on public.plan_events;
create policy plan_events_update on public.plan_events for update to authenticated
  using (created_by = auth.uid() or public.is_admin() or public.current_app_role() = 'l3')
  with check (created_by = auth.uid() or public.is_admin() or public.current_app_role() = 'l3');
drop policy if exists plan_events_delete on public.plan_events;
create policy plan_events_delete on public.plan_events for delete to authenticated
  using (created_by = auth.uid() or public.is_admin() or public.current_app_role() = 'l3');

-- an edit keeps who added it and when; it stamps updated_at
create or replace function public.plan_events_keep() returns trigger language plpgsql as $$
begin
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists plan_events_keep on public.plan_events;
create trigger plan_events_keep before update on public.plan_events for each row execute function public.plan_events_keep();

revoke all on public.plan_events from anon;
grant select, insert, update, delete on public.plan_events to authenticated;
