-- 2026-12-02 · 팀원 일정 대신 넣기: on the Calendar, anyone may put a leave / schedule in for a person of the same
-- Org Chart team (any level, above or below), and it applies at once. Who put it in is kept (created_by) and shown;
-- the person's team gets a 새로운 소식 (업무: 일정 등록). Deleting: the person, whoever put it in, or an admin.
-- Run once in the Supabase SQL Editor (after 0029 and 0031); safe to run again.

alter table public.leave_requests add column if not exists created_by uuid references public.profiles (id) on delete set null;
alter table public.leave_requests alter column created_by set default auth.uid();

-- is this person in my Org Chart team? (false when either has no team)
create or replace function public.same_team(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.team_of(p_user) = public.team_of(auth.uid()), false)
$$;
revoke all on function public.same_team(uuid) from public, anon;
grant execute on function public.same_team(uuid) to authenticated, service_role;

-- reading stays as it was (everyone's leave through list_team_leave), plus what I put in for someone else
drop policy if exists leave_select on public.leave_requests;
create policy leave_select on public.leave_requests for select to authenticated
  using (user_id = auth.uid() or created_by = auth.uid() or public.is_admin());
-- adding: for me, for my team, or anyone (admin); always as myself
drop policy if exists leave_write on public.leave_requests;
drop policy if exists leave_insert on public.leave_requests;
create policy leave_insert on public.leave_requests for insert to authenticated
  with check ((user_id = auth.uid() or public.same_team(user_id) or public.is_admin()) and created_by = auth.uid());
drop policy if exists leave_update on public.leave_requests;
create policy leave_update on public.leave_requests for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
drop policy if exists leave_delete on public.leave_requests;
create policy leave_delete on public.leave_requests for delete to authenticated
  using (user_id = auth.uid() or created_by = auth.uid() or public.is_admin());

-- everyone's leave with its reason and who put it in (the return type grows, so drop and make again)
drop function if exists public.list_team_leave(date, date, uuid[]);
create function public.list_team_leave(p_from date, p_to date, p_users uuid[])
returns table (
  id uuid,
  user_id uuid,
  leave_type public.leave_type,
  start_date date,
  end_date date,
  hours_per_day numeric,
  note text,
  created_at timestamptz,
  created_by uuid
)
language sql stable security definer set search_path = public as $$
  select l.id, l.user_id, l.leave_type, l.start_date, l.end_date, l.hours_per_day, l.note, l.created_at, l.created_by
  from public.leave_requests l
  where auth.uid() is not null
    and l.user_id = any (p_users)
    and l.end_date >= p_from
    and l.start_date <= p_to
  order by l.start_date, l.user_id
$$;
revoke all on function public.list_team_leave(date, date, uuid[]) from public, anon;
grant execute on function public.list_team_leave(date, date, uuid[]) to authenticated;

-- 새로운 소식 → 업무: "일정 등록" when someone put a leave in for another person (that person's team)
alter table public.team_news drop constraint if exists team_news_kind_check;
alter table public.team_news add constraint team_news_kind_check
  check (kind in ('notice', 'link', 'shared', 'done', 'donecheck', 'start', 'request', 'answer', 'leave'));

create or replace function public.leave_requests_news() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t text;
  who text;
  kind_label text;
begin
  if tg_op = 'DELETE' then
    delete from public.team_news where ref_id = old.id and kind = 'leave';
    return old;
  end if;
  if new.created_by is null or new.created_by = new.user_id then
    return new;
  end if;
  t := public.team_of(new.user_id);
  if t is null then
    return new;
  end if;
  who := (select name from public.profiles where id = new.user_id);
  kind_label := case new.leave_type
    when 'annual' then 'Annual leave' when 'half_am' then 'Half-day AM' when 'half_pm' then 'Half-day PM'
    when 'sick' then 'Sick leave' when 'company' then 'Company leave' when 'biz_trip' then 'Business trip'
    when 'parental' then 'Parental leave' when 'gemba_walk' then 'Gemba walk' else new.leave_type::text end;
  insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id)
  values (
    'work', 'leave', t, new.created_by,
    coalesce(who, '') || ' · ' || kind_label,
    to_char(new.start_date, 'MM/DD') || case when new.end_date <> new.start_date then '–' || to_char(new.end_date, 'MM/DD') else '' end
      || case when btrim(new.note) <> '' then ' · ' || new.note else '' end,
    new.id
  );
  return new;
end $$;
drop trigger if exists leave_requests_news on public.leave_requests;
create trigger leave_requests_news after insert or delete on public.leave_requests
  for each row execute function public.leave_requests_news();
revoke all on function public.leave_requests_news() from public, anon, authenticated;
