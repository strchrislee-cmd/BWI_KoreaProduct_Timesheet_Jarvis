-- 2026-12-01 · 카드 삭제: deleting a card hides it from your own screens (Daily Kanban, Home 업무 기록, 내 프로젝트)
-- and keeps it in the project page's 카드 이력 as 삭제됨 (it can be brought back). The Daily Log is not touched:
-- logging the same task again keeps the card deleted (its hours still count on the project page).
-- Run once in the Supabase SQL Editor (after 0029); safe to run again.

alter table public.kanban_cards add column if not exists deleted_at timestamptz;

-- a deleted card's news (새로운 소식, 0029) goes away with it; bringing the card back does not bring them back
create or replace function public.kanban_cards_deleted_news() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.team_news where card_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists kanban_cards_deleted_news on public.kanban_cards;
create trigger kanban_cards_deleted_news after update of deleted_at on public.kanban_cards
  for each row execute function public.kanban_cards_deleted_news();
revoke all on function public.kanban_cards_deleted_news() from public, anon, authenticated;

-- who may delete or bring back: the card's owner (kanban_cards_write, 0012: user_id = auth.uid()) — no change
