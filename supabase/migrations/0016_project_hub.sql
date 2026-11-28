-- 2026-11-28 · 1단계 프로젝트 허브: each project's owner (담당자, PM) chosen by admins, and links
-- (SharePoint documents and folders) anyone can add to a project.
-- Run once in the Supabase SQL Editor; safe to run again.

-- the owner: group_projects_write already lets only admins change projects
alter table public.group_projects add column if not exists owner_id uuid references public.profiles (id) on delete set null;

create table if not exists public.project_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.group_projects (id) on delete cascade,
  -- web addresses only (no javascript: and the like)
  url text not null check (url ~* '^https?://' and char_length(url) <= 2000),
  title text not null default '' check (char_length(title) <= 200),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists project_links_project_idx on public.project_links (project_id, created_at);

-- everyone signed in sees and adds links (as themselves); the person who added it, the project's
-- owner or an admin removes it; links are not edited (remove and add again)
alter table public.project_links enable row level security;
drop policy if exists project_links_select on public.project_links;
create policy project_links_select on public.project_links for select to authenticated using (true);
drop policy if exists project_links_insert on public.project_links;
create policy project_links_insert on public.project_links for insert to authenticated with check (created_by = auth.uid());
drop policy if exists project_links_delete on public.project_links;
create policy project_links_delete on public.project_links for delete to authenticated
  using (
    created_by = auth.uid()
    or public.is_admin()
    or exists (select 1 from public.group_projects p where p.id = project_id and p.owner_id = auth.uid())
  );
