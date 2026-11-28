-- 2026-11-28 · Daily Kanban: a reason can be written when a card is moved by hand
-- ("이동 기록을 남기시겠습니까?" → 예: the reason, 아니오: only the time and from → to).
-- The reason is part of the move, so it stays a history like the rest of kanban_moves (insert only).
-- Run once in the Supabase SQL Editor; safe to run again.

alter table public.kanban_moves add column if not exists note text not null default '';

do $$ begin
  alter table public.kanban_moves add constraint kanban_moves_note_length check (char_length(note) <= 500);
exception when duplicate_object then null; end $$;
