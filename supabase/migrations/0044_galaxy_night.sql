-- 0044 (2026-12-13) · Galaxy 2단계(B): 밤의 AI 태그 and the moments in each project's wiki.
--   Every night at 02:30 in Seoul the database calls the app (api/galaxy/nightly.ts, schedule in 0045). When an admin
--   has turned Galaxy AI on, the app tags the moments that are new or changed since their last tags (Claude Haiku,
--   text only, up to 3 tags each, the project's tags first) and writes every moment's text, unchanged, into its
--   project's wiki (one Anthropic memory store per project) as moments/<Task ID>/<YYYY-MM>.md.
--   Off by default: nothing is sent before an admin turns it on. Once this month's cost (Korea time) reaches the
--   admin's limit (default US$10), no new AI request starts until the next month; the wiki files are still written.
-- Run once (after 0042); safe to run again.

alter table public.org_settings add column if not exists galaxy_ai_enabled boolean not null default false;
alter table public.org_settings add column if not exists galaxy_ai_monthly_usd numeric(6, 2) not null default 10
  check (galaxy_ai_monthly_usd between 0 and 100);

-- one wiki (memory store) per project and the files written into it: the server's own record, nobody else reads it
create table if not exists public.galaxy_wikis (
  group_project_id uuid primary key references public.group_projects (id) on delete cascade,
  store_id text not null,
  -- path → { "id": memory id, "sha": sha256 of the text written }
  files jsonb not null default '{}'::jsonb check (jsonb_typeof(files) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.galaxy_wikis enable row level security;
revoke all on public.galaxy_wikis from anon, authenticated;
grant select, insert, update, delete on public.galaxy_wikis to service_role;

-- each AI request (kind 'tags': tokens and cost) and each night (kind 'night': what it did); admins read it
create table if not exists public.galaxy_ai_runs (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('tags', 'night')),
  group_project_id uuid references public.group_projects (id) on delete set null,
  model text,
  moments integer not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(10, 6) not null default 0,
  -- kind 'night': { projects, tagged, written, deleted, stopped, errors }
  summary jsonb not null default '{}'::jsonb check (jsonb_typeof(summary) = 'object'),
  created_at timestamptz not null default now()
);
create index if not exists galaxy_ai_runs_created_idx on public.galaxy_ai_runs (created_at);
alter table public.galaxy_ai_runs enable row level security;
drop policy if exists galaxy_ai_runs_select on public.galaxy_ai_runs;
create policy galaxy_ai_runs_select on public.galaxy_ai_runs for select to authenticated using (public.is_admin());
revoke all on public.galaxy_ai_runs from anon, authenticated;
grant select on public.galaxy_ai_runs to authenticated;
grant select, insert, update, delete on public.galaxy_ai_runs to service_role;
