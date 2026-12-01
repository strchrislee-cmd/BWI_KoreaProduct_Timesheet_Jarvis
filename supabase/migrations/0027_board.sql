-- 2026-12-01 · 게시판: posts with tags (공지사항 · 업데이트 히스토리 · 일반), formatted text (bold, italic, size,
-- colour, links) and pasted pictures (Storage, 0028), pinned posts, comments, and what each person has read.
-- Everyone signed in reads and writes; a post or comment is changed or deleted by its author or an admin;
-- admins and L3s pin. Run once in the Supabase SQL Editor (after 0013); safe to run again.

create table if not exists public.board_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null,
  -- the editor's document (TipTap JSON); pictures are kept as Storage paths (board/…), never as data
  body jsonb not null default '{}'::jsonb,
  -- the plain text of the body (list previews)
  body_text text not null default '',
  tags text[] not null default array['일반'],
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(btrim(title)) between 1 and 200),
  check (char_length(body_text) <= 20000),
  check (cardinality(tags) between 1 and 3 and tags <@ array['공지사항', '업데이트 히스토리', '일반'])
);
create index if not exists board_posts_created on public.board_posts (created_at desc);

create table if not exists public.board_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.board_posts (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  check (char_length(btrim(body)) between 1 and 2000)
);
create index if not exists board_comments_post on public.board_comments (post_id, created_at);

-- the posts each person has opened (unread = no row)
create table if not exists public.board_reads (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  post_id uuid not null references public.board_posts (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

alter table public.board_posts enable row level security;
alter table public.board_comments enable row level security;
alter table public.board_reads enable row level security;

drop policy if exists board_posts_select on public.board_posts;
create policy board_posts_select on public.board_posts for select to authenticated using (true);
drop policy if exists board_posts_insert on public.board_posts;
create policy board_posts_insert on public.board_posts for insert to authenticated
  with check (author_id = auth.uid() and not pinned);
drop policy if exists board_posts_update on public.board_posts;
create policy board_posts_update on public.board_posts for update to authenticated
  using (author_id = auth.uid() or public.is_admin()) with check (author_id = auth.uid() or public.is_admin());
drop policy if exists board_posts_delete on public.board_posts;
create policy board_posts_delete on public.board_posts for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

drop policy if exists board_comments_select on public.board_comments;
create policy board_comments_select on public.board_comments for select to authenticated using (true);
drop policy if exists board_comments_insert on public.board_comments;
create policy board_comments_insert on public.board_comments for insert to authenticated with check (author_id = auth.uid());
drop policy if exists board_comments_delete on public.board_comments;
create policy board_comments_delete on public.board_comments for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

drop policy if exists board_reads_own on public.board_reads;
create policy board_reads_own on public.board_reads for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- an edit keeps the author, the time it was written and the pin (pinning is set_board_pin's); it stamps updated_at
create or replace function public.board_posts_keep() returns trigger language plpgsql as $$
begin
  new.author_id := old.author_id;
  new.created_at := old.created_at;
  if current_setting('board.pinning', true) is distinct from 'on' then
    new.pinned := old.pinned;
    new.updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists board_posts_keep on public.board_posts;
create trigger board_posts_keep before update on public.board_posts for each row execute function public.board_posts_keep();

-- pin / unpin a post: admins and L3s
create or replace function public.set_board_pin(p_id uuid, p_pinned boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.current_app_role() = 'l3') then
    raise exception 'only admins and L3s pin posts' using errcode = '42501';
  end if;
  perform set_config('board.pinning', 'on', true);
  update public.board_posts set pinned = coalesce(p_pinned, false) where id = p_id;
  if not found then
    raise exception 'post not found' using errcode = 'P0002';
  end if;
  perform set_config('board.pinning', 'off', true);
end $$;

revoke all on function public.set_board_pin(uuid, boolean) from public, anon;
grant execute on function public.set_board_pin(uuid, boolean) to authenticated;
grant select, insert, update, delete on public.board_posts, public.board_comments, public.board_reads to authenticated;
