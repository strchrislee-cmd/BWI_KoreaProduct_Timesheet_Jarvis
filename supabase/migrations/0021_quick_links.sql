-- 2026-11-30 · Home 퀵링크: my own links (only I see them) and team links (everyone with the same Org
-- Chart team name sees them). A link is a card: name, a short description, the address. Its history
-- starts with the day it was made; anyone who sees the link adds dated memos to it.
-- Team links: anyone in the team adds one; the person who made it and admins change or delete it.
-- Run once in the Supabase SQL Editor; safe to run again.

create table if not exists public.quick_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- null: mine only; a team name: shared with everyone whose Org Chart team is that name
  team text check (team is null or btrim(team) <> ''),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 200),
  url text not null check (url ~* '^https?://[^\s]+$' and char_length(url) <= 2000),
  -- copied from a project hub link (kept for reference only; the quick link is its own copy)
  source_link_id uuid references public.project_links (id) on delete set null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists quick_links_user_idx on public.quick_links (user_id);
create index if not exists quick_links_team_idx on public.quick_links (team) where team is not null;

create table if not exists public.quick_link_notes (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.quick_links (id) on delete cascade,
  user_id uuid default auth.uid() references public.profiles (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists quick_link_notes_link_idx on public.quick_link_notes (link_id, created_at);

-- my Org Chart team name ('' when none)
create or replace function public.my_team()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select btrim(team) from public.profiles where id = auth.uid()), '')
$$;

-- who made it, when and which team never change; updated_at follows every change
create or replace function public.quick_links_keep() returns trigger language plpgsql as $$
begin
  new.user_id := old.user_id;
  new.team := old.team;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists quick_links_keep on public.quick_links;
create trigger quick_links_keep before update on public.quick_links
  for each row execute function public.quick_links_keep();

alter table public.quick_links enable row level security;
-- mine; team links of my team; admins every team link (never someone's own links)
drop policy if exists quick_links_select on public.quick_links;
create policy quick_links_select on public.quick_links for select to authenticated
  using (user_id = auth.uid() or (team is not null and (team = public.my_team() or public.is_admin())));
-- as myself, for me or for my own team
drop policy if exists quick_links_insert on public.quick_links;
create policy quick_links_insert on public.quick_links for insert to authenticated
  with check (user_id = auth.uid() and (team is null or (public.my_team() <> '' and team = public.my_team())));
-- the person who made it; admins also a team link
drop policy if exists quick_links_update on public.quick_links;
create policy quick_links_update on public.quick_links for update to authenticated
  using (user_id = auth.uid() or (team is not null and public.is_admin()))
  with check (user_id = auth.uid() or (team is not null and public.is_admin()));
drop policy if exists quick_links_delete on public.quick_links;
create policy quick_links_delete on public.quick_links for delete to authenticated
  using (user_id = auth.uid() or (team is not null and public.is_admin()));

alter table public.quick_link_notes enable row level security;
-- the memos of a link you can see (the link's own rules decide)
drop policy if exists quick_link_notes_select on public.quick_link_notes;
create policy quick_link_notes_select on public.quick_link_notes for select to authenticated
  using (exists (select 1 from public.quick_links l where l.id = link_id));
drop policy if exists quick_link_notes_insert on public.quick_link_notes;
create policy quick_link_notes_insert on public.quick_link_notes for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.quick_links l where l.id = link_id));
-- the memo's author, the link's maker and admins remove a memo
drop policy if exists quick_link_notes_delete on public.quick_link_notes;
create policy quick_link_notes_delete on public.quick_link_notes for delete to authenticated
  using (user_id = auth.uid() or public.is_admin()
         or exists (select 1 from public.quick_links l where l.id = link_id and l.user_id = auth.uid()));

revoke all on public.quick_links, public.quick_link_notes from anon;
grant select, insert, update, delete on public.quick_links to authenticated, service_role;
grant select, insert, delete on public.quick_link_notes to authenticated;
revoke update on public.quick_link_notes from authenticated;
grant select, insert, update, delete on public.quick_link_notes to service_role;
revoke all on function public.my_team() from public, anon;
grant execute on function public.my_team() to authenticated, service_role;
