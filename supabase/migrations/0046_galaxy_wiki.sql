-- 0046 (2026-12-13) · Galaxy 위키: moment numbers, the Work log row a moment came from, and the project wiki.
--   모멘트 번호: every moment gets M1, M2 … in its project ("해당 프로젝트와 타입이 같으면, M 넘버링을 공유"; the example
--     goes on to M2 under another Type of the same project, so the number runs per project). Given once, when the
--     moment is written; it stays. A card later moved to another project keeps its moments' numbers.
--   Content: the Work log row's Content when the moment was written from that row (M in the Work log). The Work
--     log shows a moment on the rows with the same Project · Type · Task · Content; it stays as written.
--   위키 글: pages people write about a project (the board's editor and pictures), one level of sub-pages, and
--     comments. Everyone signed in reads them; the writer and admins change or delete a page. A new page is news in
--     새로운 소식 → 위키 (for everyone).
-- Run once (after 0042); safe to run again.

-- ── 모멘트 번호 · Content ──
alter table public.task_moments add column if not exists seq integer;
alter table public.task_moments add column if not exists content text check (content is null or char_length(content) <= 2000);

-- moments written before: numbered in their project in the order they were written
update public.task_moments m set seq = t.rn + t.base
from (
  select m2.id,
         row_number() over (partition by c.group_project_id order by m2.created_at, m2.id) as rn,
         coalesce((select max(m3.seq) from public.task_moments m3 join public.kanban_cards c3 on c3.id = m3.card_id
                   where c3.group_project_id is not distinct from c.group_project_id), 0) as base
  from public.task_moments m2 join public.kanban_cards c on c.id = m2.card_id
  where m2.seq is null
) t
where m.id = t.id;
alter table public.task_moments alter column seq set not null;

-- the next number of the card's project (security definer: it counts the moments the writer cannot see too)
create or replace function public.task_moments_seq() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p uuid;
begin
  select group_project_id into p from public.kanban_cards where id = new.card_id;
  perform pg_advisory_xact_lock(hashtext('task_moments_seq:' || coalesce(p::text, '-')));
  select coalesce(max(m.seq), 0) + 1 into new.seq
    from public.task_moments m join public.kanban_cards c on c.id = m.card_id
   where c.group_project_id is not distinct from p;
  return new;
end $$;
drop trigger if exists task_moments_seq on public.task_moments;
create trigger task_moments_seq before insert on public.task_moments for each row execute function public.task_moments_seq();

-- 0042's guard, and now the number and the Content stay too
create or replace function public.task_moments_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  new.card_id := old.card_id;
  new.author_id := old.author_id;
  new.created_at := old.created_at;
  new.seq := old.seq;
  new.content := old.content;
  if coalesce(public.request_role(), '') <> 'service_role' then
    new.ai_tags := array(select t from unnest(old.ai_tags) as t where t = any (new.ai_tags));
    new.ai_tagged_at := old.ai_tagged_at;
  end if;
  if new.title is distinct from old.title or new.body is distinct from old.body
     or new.images is distinct from old.images or new.tags is distinct from old.tags then
    new.edited_at := now();
  end if;
  return new;
end $$;

-- ── 위키 글 ──
create table if not exists public.wiki_pages (
  id uuid primary key default gen_random_uuid(),
  group_project_id uuid not null references public.group_projects (id) on delete cascade,
  -- a sub-page: under a top page of the same project (one level); deleting that page makes it a top page
  parent_id uuid references public.wiki_pages (id) on delete set null,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  -- the board's editor document (TipTap JSON); pictures are Storage paths in the board bucket (0028)
  body jsonb not null default '{}'::jsonb,
  body_text text not null default '' check (char_length(body_text) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists wiki_pages_project_idx on public.wiki_pages (group_project_id, created_at);
create index if not exists wiki_pages_parent_idx on public.wiki_pages (parent_id);

-- a page stays in its project, under its page, by its writer; a sub-page goes under a top page of its project
create or replace function public.wiki_pages_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.group_project_id := old.group_project_id;
    new.author_id := old.author_id;
    new.created_at := old.created_at;
    -- only the parent's deletion (on delete set null) takes a sub-page out from under it
    if new.parent_id is not null then
      new.parent_id := old.parent_id;
    end if;
    if new.title is distinct from old.title or new.body is distinct from old.body then
      new.updated_at := now();
    else
      new.updated_at := old.updated_at;
    end if;
    return new;
  end if;
  if new.parent_id is not null and not exists (
    select 1 from public.wiki_pages p where p.id = new.parent_id and p.parent_id is null and p.group_project_id = new.group_project_id
  ) then
    raise exception 'a sub-page goes under a top page of the same project' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists wiki_pages_guard on public.wiki_pages;
create trigger wiki_pages_guard before insert or update on public.wiki_pages for each row execute function public.wiki_pages_guard();

create table if not exists public.wiki_comments (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.wiki_pages (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists wiki_comments_page_idx on public.wiki_comments (page_id, created_at);

alter table public.wiki_pages enable row level security;
drop policy if exists wiki_pages_select on public.wiki_pages;
create policy wiki_pages_select on public.wiki_pages for select to authenticated using (true);
drop policy if exists wiki_pages_insert on public.wiki_pages;
create policy wiki_pages_insert on public.wiki_pages for insert to authenticated with check (author_id = auth.uid());
drop policy if exists wiki_pages_update on public.wiki_pages;
create policy wiki_pages_update on public.wiki_pages for update to authenticated
  using (author_id = auth.uid() or public.is_admin()) with check (author_id = auth.uid() or public.is_admin());
drop policy if exists wiki_pages_delete on public.wiki_pages;
create policy wiki_pages_delete on public.wiki_pages for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

alter table public.wiki_comments enable row level security;
drop policy if exists wiki_comments_select on public.wiki_comments;
create policy wiki_comments_select on public.wiki_comments for select to authenticated using (true);
drop policy if exists wiki_comments_insert on public.wiki_comments;
create policy wiki_comments_insert on public.wiki_comments for insert to authenticated with check (author_id = auth.uid());
drop policy if exists wiki_comments_delete on public.wiki_comments;
create policy wiki_comments_delete on public.wiki_comments for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

revoke all on public.wiki_pages, public.wiki_comments from anon, authenticated;
grant select, insert, update, delete on public.wiki_pages to authenticated, service_role;
grant select, insert, delete on public.wiki_comments to authenticated;
grant select, insert, update, delete on public.wiki_comments to service_role;

-- ── 새로운 소식 → 위키: a new page (for everyone; removed with the page) ──
alter table public.team_news drop constraint if exists team_news_tab_check;
alter table public.team_news add constraint team_news_tab_check check (tab in ('team', 'work', 'wiki'));
alter table public.team_news drop constraint if exists team_news_kind_check;
alter table public.team_news add constraint team_news_kind_check
  check (kind in ('notice', 'link', 'shared', 'done', 'donecheck', 'start', 'request', 'answer', 'leave', 'wiki'));

create or replace function public.wiki_pages_news() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.team_news where ref_id = old.id and kind = 'wiki';
    return old;
  end if;
  insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id)
  values ('wiki', 'wiki', null, new.author_id, new.title, coalesce((select name from public.group_projects where id = new.group_project_id), ''), new.id);
  return new;
end $$;
drop trigger if exists wiki_pages_news on public.wiki_pages;
create trigger wiki_pages_news after insert or delete on public.wiki_pages
  for each row execute function public.wiki_pages_news();
