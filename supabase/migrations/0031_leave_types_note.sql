-- 2026-12-02 · 휴가: two more kinds (Parental leave, Gemba walk), and the reason (note) is shown to everyone —
-- the Leave calendar and the Home 휴가 widget (0018 kept it with the person and admins; the notes written before
-- are open too, as the user decided).
-- Run once in the Supabase SQL Editor; safe to run again.

alter type public.leave_type add value if not exists 'parental';
alter type public.leave_type add value if not exists 'gemba_walk';

-- everyone's leave for the people asked for, with its reason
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
  select l.id, l.user_id, l.leave_type, l.start_date, l.end_date, l.hours_per_day, l.note, l.created_at
  from public.leave_requests l
  where auth.uid() is not null
    and l.user_id = any (p_users)
    and l.end_date >= p_from
    and l.start_date <= p_to
  order by l.start_date, l.user_id
$$;

revoke all on function public.list_team_leave(date, date, uuid[]) from public, anon;
grant execute on function public.list_team_leave(date, date, uuid[]) to authenticated;
