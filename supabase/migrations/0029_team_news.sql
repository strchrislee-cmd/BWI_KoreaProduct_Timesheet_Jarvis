-- 2026-12-01 · 새로운 소식 (Home): what changed for the team, in two tabs —
--   팀공지: a new 공지사항 post on the board (everyone); a team link added, or a link of mine turned into a team
--           link (that team);
--   업무:   a teammate's card moved to Done or DoneCheck, a new task started (a new card), an urgent request sent
--           or accepted / scheduled (the Org Chart team of the person who did it).
-- Rows are written only by the triggers below (never by the app); each person marks what they have read.
-- And: 내 링크 → 팀 링크로 전환 (share_quick_link), by the person who made the link.
-- Run once in the Supabase SQL Editor (after 0021 and 0027); safe to run again.

create table if not exists public.team_news (
  id uuid primary key default gen_random_uuid(),
  tab text not null check (tab in ('team', 'work')),
  kind text not null check (kind in ('notice', 'link', 'shared', 'done', 'donecheck', 'start', 'request', 'answer')),
  -- null: for everyone; else the Org Chart team it is for
  team text check (team is null or btrim(team) <> ''),
  actor_id uuid references public.profiles (id) on delete set null,
  title text not null default '',
  -- a second line: a card's Project · Type, the person a request went to, …
  detail text not null default '',
  -- what it is about: a board post, a quick link, a work request or a Kanban card
  ref_id uuid,
  -- a card's news goes with the card (e.g. a card made while a Daily Log row was being written, removed again)
  card_id uuid references public.kanban_cards (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists team_news_team_idx on public.team_news (team, created_at desc);
create index if not exists team_news_created_idx on public.team_news (created_at desc);
create index if not exists team_news_ref_idx on public.team_news (ref_id);

-- the news each person has opened (unread = no row)
create table if not exists public.team_news_reads (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  news_id uuid not null references public.team_news (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, news_id)
);

-- the Org Chart team of a person (null when none)
create or replace function public.team_of(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select nullif(btrim(team), '') from public.profiles where id = p_user
$$;

-- ── 팀공지: a new 공지사항 post ──
create or replace function public.board_posts_news() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.team_news where ref_id = old.id and kind = 'notice';
    return old;
  end if;
  if '공지사항' = any (new.tags) then
    insert into public.team_news (tab, kind, team, actor_id, title, ref_id) values ('team', 'notice', null, new.author_id, new.title, new.id);
  end if;
  return new;
end $$;
drop trigger if exists board_posts_news on public.board_posts;
create trigger board_posts_news after insert or delete on public.board_posts
  for each row execute function public.board_posts_news();

-- ── 팀공지: a team link added, or a link of mine turned into a team link ──
create or replace function public.quick_links_news() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.team_news where ref_id = old.id and kind in ('link', 'shared');
    return old;
  end if;
  if tg_op = 'INSERT' and new.team is not null then
    insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id) values ('team', 'link', new.team, new.user_id, new.title, new.description, new.id);
  elsif tg_op = 'UPDATE' and old.team is null and new.team is not null then
    insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id) values ('team', 'shared', new.team, new.user_id, new.title, new.description, new.id);
  end if;
  return new;
end $$;
drop trigger if exists quick_links_news on public.quick_links;
create trigger quick_links_news after insert or update or delete on public.quick_links
  for each row execute function public.quick_links_news();

-- who made a link, when, and its team never change — except 내 링크 → 팀 링크 through share_quick_link
create or replace function public.quick_links_keep() returns trigger language plpgsql as $$
begin
  new.user_id := old.user_id;
  if not (old.team is null and coalesce(current_setting('quick_links.sharing', true), '') = 'on') then
    new.team := old.team;
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;

-- 내 링크 → 팀 링크 (my Org Chart team); the link's history says so
create or replace function public.share_quick_link(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  t text := public.my_team();
begin
  if t = '' then
    raise exception '조직도에 팀이 있어야 팀 링크로 바꿀 수 있습니다';
  end if;
  perform set_config('quick_links.sharing', 'on', true);
  update public.quick_links set team = t where id = p_id and user_id = auth.uid() and team is null;
  if not found then
    perform set_config('quick_links.sharing', 'off', true);
    raise exception '내가 만든 내 링크만 팀 링크로 바꿀 수 있습니다';
  end if;
  perform set_config('quick_links.sharing', 'off', true);
  insert into public.quick_link_notes (link_id, user_id, body) values (p_id, auth.uid(), '팀 링크로 전환');
end $$;

-- ── 업무: a new task (a new card), a card moved to Done or DoneCheck ──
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
  -- moving a board card moves every task row of its Project · Type: one news for them
  if k <> 'start' and exists (
    select 1 from public.team_news n join public.kanban_cards x on x.id = n.card_id
    where n.kind = k and n.actor_id = c.user_id and n.created_at > now() - interval '2 minutes'
      and x.group_project_id is not distinct from c.group_project_id
      and x.work_type_id is not distinct from c.work_type_id
      and (c.group_project_id is not null or btrim(x.label) = btrim(c.label))
  ) then
    return new;
  end if;
  insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id, card_id)
  values ('work', k, t, c.user_id, coalesce(nullif(btrim(c.description), ''), '(내용 없음)'), public.card_place(c), c.id, c.id);
  return new;
end $$;

-- a card's Project · Type as one line
create or replace function public.card_place(c public.kanban_cards) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select name from public.group_projects where id = c.group_project_id), nullif(btrim(c.label), ''), '프로젝트 없음')
    || coalesce(' · ' || (select name from public.work_types where id = c.work_type_id), '')
$$;

drop trigger if exists kanban_moves_news on public.kanban_moves;
create trigger kanban_moves_news after insert on public.kanban_moves
  for each row execute function public.kanban_moves_news();

-- a card that takes over another task (Daily Log row being written, 2026-12-01) or is renamed: its news say the new name
create or replace function public.kanban_cards_news() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.team_news set title = coalesce(nullif(btrim(new.description), ''), '(내용 없음)'), detail = public.card_place(new)
  where card_id = new.id and kind = 'start';
  return new;
end $$;
drop trigger if exists kanban_cards_news on public.kanban_cards;
create trigger kanban_cards_news after update of description, work_type_id, label on public.kanban_cards
  for each row execute function public.kanban_cards_news();

-- ── 업무: an urgent request sent, accepted or scheduled ──
create or replace function public.work_requests_news() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t text;
  who text;
begin
  if tg_op = 'INSERT' then
    t := public.team_of(new.from_id);
    who := (select name from public.profiles where id = new.to_id);
    if t is not null then
      insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id) values ('work', 'request', t, new.from_id, new.task, coalesce('→ ' || who, ''), new.id);
    end if;
  elsif old.status = 'open' and new.status in ('accepted', 'scheduled') then
    t := public.team_of(new.to_id);
    who := (select name from public.profiles where id = new.from_id);
    if t is not null then
      insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id)
      values ('work', 'answer', t, new.to_id, new.task, case when new.status = 'accepted' then '수락' else '일정 잡음' end || coalesce(' · ' || who || '의 요청', ''), new.id);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists work_requests_news on public.work_requests;
create trigger work_requests_news after insert or update of status on public.work_requests
  for each row execute function public.work_requests_news();

-- ── who sees what ──
alter table public.team_news enable row level security;
-- news for everyone, and news of my own Org Chart team
drop policy if exists team_news_select on public.team_news;
create policy team_news_select on public.team_news for select to authenticated
  using (team is null or team = public.my_team());
-- no insert / update / delete policies: only the triggers above write news

alter table public.team_news_reads enable row level security;
drop policy if exists team_news_reads_select on public.team_news_reads;
create policy team_news_reads_select on public.team_news_reads for select to authenticated
  using (user_id = auth.uid());
drop policy if exists team_news_reads_insert on public.team_news_reads;
create policy team_news_reads_insert on public.team_news_reads for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.team_news n where n.id = news_id));

revoke all on public.team_news, public.team_news_reads from anon;
revoke all on public.team_news from authenticated;
grant select on public.team_news to authenticated;
revoke all on public.team_news_reads from authenticated;
grant select, insert on public.team_news_reads to authenticated;
grant select, insert, update, delete on public.team_news, public.team_news_reads to service_role;

revoke all on function public.share_quick_link(uuid) from public, anon;
grant execute on function public.share_quick_link(uuid) to authenticated, service_role;
revoke all on function public.team_of(uuid) from public, anon, authenticated;
revoke all on function public.card_place(public.kanban_cards) from public, anon, authenticated;
revoke all on function public.board_posts_news(), public.quick_links_news(), public.kanban_moves_news(), public.kanban_cards_news(), public.work_requests_news() from public, anon, authenticated;
