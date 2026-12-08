-- 0041 (2026-12-08)
-- 새로운 소식 → 업무: Done · DoneCheck news per task (Project · Type · Task), not per Project · Type. Since 2026-12-08
--   the board has a card per Task, so two cards of the same Project · Type moved to Done one after another are two
--   news. The same task moved again within 2 minutes (Done → Doing → Done) still makes one news.
--   Only kanban_moves_news() changes (0029); the trigger and the rules (RLS) are unchanged.
-- Run once (after 0040); safe to run again.

create or replace function public.kanban_moves_news() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c public.kanban_cards;
  t text;
  k text;
begin
  if new.from_status is null then
    k := 'start';
  elsif new.to_status::text in ('done', 'donecheck') then
    k := new.to_status::text;
  else
    return new;
  end if;
  select * into c from public.kanban_cards where id = new.card_id;
  if not found then
    return new;
  end if;
  t := public.team_of(c.user_id);
  if t is null then
    return new;
  end if;
  -- one news for the same task (Project · Type · Task) within 2 minutes
  if k <> 'start' and exists (
    select 1 from public.team_news n join public.kanban_cards x on x.id = n.card_id
    where n.kind = k and n.actor_id = c.user_id and n.created_at > now() - interval '2 minutes'
      and x.group_project_id is not distinct from c.group_project_id
      and x.work_type_id is not distinct from c.work_type_id
      and (c.group_project_id is not null or btrim(x.label) = btrim(c.label))
      and btrim(x.description) = btrim(c.description)
  ) then
    return new;
  end if;
  insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id, card_id)
  values ('work', k, t, c.user_id, coalesce(nullif(btrim(c.description), ''), '(내용 없음)'), public.card_place(c), c.id, c.id);
  return new;
end $$;
