-- 2026-12-04 · 게시판 온보딩안내서: a fourth tag (tab). Everyone writes posts with it, and everyone edits them (not
-- only the author); the tag stays on when someone else edits. Each edit of an 온보딩안내서 post is kept: when, who,
-- what changed (제목 · 본문 · 태그) and an optional note of what was changed (수정 내용).
-- Run once in the Supabase SQL Editor (after 0027); safe to run again.

-- ── 1) the tag ──
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.board_posts'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%tags%'
  loop
    execute format('alter table public.board_posts drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.board_posts add constraint board_posts_tags_check
  check (cardinality(tags) between 1 and 3 and tags <@ array['공지사항', '온보딩안내서', '업데이트 히스토리', '일반']);

-- ── 2) who edits: the author, an admin, or anyone when it is an 온보딩안내서 post (and stays one) ──
drop policy if exists board_posts_update on public.board_posts;
create policy board_posts_update on public.board_posts for update to authenticated
  using (author_id = auth.uid() or public.is_admin() or '온보딩안내서' = any (tags))
  with check (author_id = auth.uid() or public.is_admin() or '온보딩안내서' = any (tags));

-- ── 3) the edit history (written only by the trigger below) ──
create table if not exists public.board_post_edits (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.board_posts (id) on delete cascade,
  editor_id uuid references public.profiles (id) on delete set null,
  edited_at timestamptz not null default now(),
  -- what changed: 제목 · 본문 · 태그
  changed text[] not null default '{}',
  -- 수정 내용, written by the editor (may be empty)
  note text not null default '' check (char_length(note) <= 500)
);
create index if not exists board_post_edits_post on public.board_post_edits (post_id, edited_at desc);

create or replace function public.board_posts_edit_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  what text[] := '{}';
begin
  if not ('온보딩안내서' = any (old.tags) or '온보딩안내서' = any (new.tags)) then
    return new;
  end if;
  if new.title is distinct from old.title then what := what || '제목'::text; end if;
  if new.body is distinct from old.body or new.body_text is distinct from old.body_text then what := what || '본문'::text; end if;
  if new.tags is distinct from old.tags then what := what || '태그'::text; end if;
  if cardinality(what) = 0 then
    return new;
  end if;
  insert into public.board_post_edits (post_id, editor_id, changed, note)
  values (new.id, auth.uid(), what, left(btrim(coalesce(current_setting('board.edit_note', true), '')), 500));
  return new;
end $$;
drop trigger if exists board_posts_edit_log on public.board_posts;
create trigger board_posts_edit_log after update on public.board_posts
  for each row execute function public.board_posts_edit_log();

-- saving an edit with its 수정 내용 (runs as the caller, so the rules above decide who may edit)
create or replace function public.update_board_post(p_id uuid, p_title text, p_body jsonb, p_body_text text, p_tags text[], p_note text default '')
returns void language plpgsql set search_path = public as $$
begin
  perform set_config('board.edit_note', coalesce(p_note, ''), true);
  update public.board_posts set title = btrim(p_title), body = p_body, body_text = p_body_text, tags = p_tags where id = p_id;
  if not found then
    raise exception '내 글(관리자는 모든 글, 온보딩안내서는 누구나)만 고칠 수 있습니다' using errcode = '42501';
  end if;
  perform set_config('board.edit_note', '', true);
end $$;

alter table public.board_post_edits enable row level security;
drop policy if exists board_post_edits_select on public.board_post_edits;
create policy board_post_edits_select on public.board_post_edits for select to authenticated using (true);
-- no insert / update / delete policies: only the trigger writes the history

revoke all on public.board_post_edits from anon, authenticated;
grant select on public.board_post_edits to authenticated;
grant select, insert, update, delete on public.board_post_edits to service_role;
revoke all on function public.update_board_post(uuid, text, jsonb, text, text[], text) from public, anon;
grant execute on function public.update_board_post(uuid, text, jsonb, text, text[], text) to authenticated;
revoke all on function public.board_posts_edit_log() from public, anon, authenticated;
