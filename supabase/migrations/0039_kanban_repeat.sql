-- 0039 (2026-12-07)
-- Daily Kanban Repeat: a column after Done for work that comes back every time (a weekly meeting). Logged in the Daily
--   Log, a Repeat card is Doing like any card; when another task becomes Doing it goes back to Repeat (not Hold).
--   kanban_cards.repeat marks a Repeat card while it is Doing: set by moving it to Repeat, kept while it is Doing,
--   cleared by moving it to any other column. Repeat cards count no days (n일째) and are left out of Home 업무 기록.
--   The rules (RLS) of kanban_cards and kanban_moves are unchanged: your own cards only.
-- Run once (after 0038); safe to run again.

alter type public.kanban_status add value if not exists 'repeat';

alter table public.kanban_cards add column if not exists repeat boolean not null default false;
