-- 2026-11-29 · Home 위젯 · Leave 팀원 · Non-Work 추가
-- 1) Everyone signed in sees everyone's leave (type, dates, hours) — the Leave calendar's team
--    checkboxes and the Home 휴가 widget. The note stays with the person and admins.
-- 2) Non-Work items (점심 · 휴식 · 퇴근 …) are a list admins add to, like projects.
-- Run once in the Supabase SQL Editor; safe to run again.

-- ── 1) leave for the people asked for, the note only for yourself (or admins) ──
-- leave_requests keeps its own rules (yourself or admins); this function is the only wider read
create or replace function public.list_team_leave(p_from date, p_to date, p_users uuid[])
returns table (
  id uuid,
  user_id uuid,
  leave_type public.leave_type,
  start_date date,
  end_date date,
  hours_per_day numeric,
  note text,
  created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select l.id, l.user_id, l.leave_type, l.start_date, l.end_date, l.hours_per_day,
         case when l.user_id = auth.uid() or public.is_admin() then l.note else '' end,
         l.created_at
  from public.leave_requests l
  where auth.uid() is not null
    and l.user_id = any (p_users)
    and l.end_date >= p_from
    and l.start_date <= p_to
  order by l.start_date, l.user_id
$$;

revoke all on function public.list_team_leave(date, date, uuid[]) from public, anon;
grant execute on function public.list_team_leave(date, date, uuid[]) to authenticated;

-- ── 2) Non-Work items: everyone reads, admins add · rename · reorder · remove ──
-- removing one only takes it out of the Daily Log choices; logs that used it keep their text
create table if not exists public.nonwork_items (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 40),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

insert into public.nonwork_items (name, sort_order)
values ('점심', 1), ('휴식', 2), ('퇴근', 3)
on conflict (name) do nothing;

alter table public.nonwork_items enable row level security;
drop policy if exists nonwork_items_select on public.nonwork_items;
create policy nonwork_items_select on public.nonwork_items for select to authenticated using (true);
drop policy if exists nonwork_items_write on public.nonwork_items;
create policy nonwork_items_write on public.nonwork_items for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());
