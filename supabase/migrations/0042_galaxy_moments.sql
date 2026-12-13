-- 0042 (2026-12-13) · Galaxy 1단계: 모멘트 (task_moments) and AI 제안선 (galaxy_suggestions).
--   모멘트: anyone who can see a Task card writes a moment on it (a decision, a measurement, a problem) — a title,
--     plain text where [[NOVA-0004]] points at another Task, up to 4 pictures (paths in the private Storage bucket
--     "moments", 0043) and the writer's tags. ai_tags are added at night by the server (a later step); the writer
--     and admins may take them off but not add them. Who sees a moment: whoever sees its card (kanban_cards rules).
--     The writer and admins change or delete it; its card, writer and time stay.
--   제안선: lines between two Task cards of one project that the weekly wiki build suggests (a later step writes
--     them, with the service role). Seen by whoever sees both cards. 맞아요 / 아니에요 / 되돌리기 go through
--     decide_galaxy_suggestion(): anyone who sees both cards (the project's viewers), with who and when kept.
-- Run once (after 0041); safe to run again.

-- ── task_moments ──
create or replace function public.moment_tags_ok(t text[]) returns boolean language sql immutable as $$
  select coalesce(bool_and(char_length(x) between 1 and 20 and x !~ '[[:space:]#,]'), true) from unnest(t) as x
$$;

create table if not exists public.task_moments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.kanban_cards (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  body text not null default '' check (char_length(body) <= 2000),
  images text[] not null default '{}' check (cardinality(images) <= 4),
  tags text[] not null default '{}' check (cardinality(tags) <= 8 and public.moment_tags_ok(tags)),
  ai_tags text[] not null default '{}' check (cardinality(ai_tags) <= 6 and public.moment_tags_ok(ai_tags)),
  ai_tagged_at timestamptz,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index if not exists task_moments_card_idx on public.task_moments (card_id, created_at);
create index if not exists task_moments_new_idx on public.task_moments (coalesce(edited_at, created_at));

-- a moment stays on its card, by its writer, at its time; people may take AI tags off but not add them
create or replace function public.task_moments_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  new.card_id := old.card_id;
  new.author_id := old.author_id;
  new.created_at := old.created_at;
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
drop trigger if exists task_moments_guard on public.task_moments;
create trigger task_moments_guard before update on public.task_moments for each row execute function public.task_moments_guard();

alter table public.task_moments enable row level security;
-- the card's own rules decide: these sub-queries only find cards the caller may see
drop policy if exists task_moments_select on public.task_moments;
create policy task_moments_select on public.task_moments for select to authenticated
  using (exists (select 1 from public.kanban_cards c where c.id = card_id));
drop policy if exists task_moments_insert on public.task_moments;
create policy task_moments_insert on public.task_moments for insert to authenticated
  with check (author_id = auth.uid() and ai_tags = '{}' and ai_tagged_at is null
              and exists (select 1 from public.kanban_cards c where c.id = card_id));
drop policy if exists task_moments_update on public.task_moments;
create policy task_moments_update on public.task_moments for update to authenticated
  using (author_id = auth.uid() or public.is_admin())
  with check (author_id = auth.uid() or public.is_admin());
drop policy if exists task_moments_delete on public.task_moments;
create policy task_moments_delete on public.task_moments for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

revoke all on public.task_moments from anon;
grant select, insert, update, delete on public.task_moments to authenticated, service_role;

-- ── galaxy_suggestions ──
create table if not exists public.galaxy_suggestions (
  id uuid primary key default gen_random_uuid(),
  group_project_id uuid not null references public.group_projects (id) on delete cascade,
  card_a uuid not null references public.kanban_cards (id) on delete cascade,
  card_b uuid not null references public.kanban_cards (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 1 and 300),
  tags text[] not null default '{}' check (cardinality(tags) <= 6 and public.moment_tags_ok(tags)),
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  status text not null default 'suggested' check (status in ('suggested', 'confirmed', 'dismissed')),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (card_a < card_b),
  unique (group_project_id, card_a, card_b)
);

alter table public.galaxy_suggestions enable row level security;
drop policy if exists galaxy_suggestions_select on public.galaxy_suggestions;
create policy galaxy_suggestions_select on public.galaxy_suggestions for select to authenticated
  using (exists (select 1 from public.kanban_cards c where c.id = card_a)
         and exists (select 1 from public.kanban_cards c where c.id = card_b));
revoke all on public.galaxy_suggestions from anon, authenticated;
grant select on public.galaxy_suggestions to authenticated;
grant select, insert, update, delete on public.galaxy_suggestions to service_role;

-- 맞아요 (confirmed) · 아니에요 (dismissed) · 되돌리기 (suggested): anyone who sees both cards
create or replace function public.decide_galaxy_suggestion(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_status is null or p_status not in ('suggested', 'confirmed', 'dismissed') then
    raise exception 'bad status' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.galaxy_suggestions s
      join public.kanban_cards a on a.id = s.card_a
      join public.kanban_cards b on b.id = s.card_b
    where s.id = p_id
      and a.user_id in (select public.visible_user_ids())
      and b.user_id in (select public.visible_user_ids())
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.galaxy_suggestions
     set status = p_status,
         decided_by = case when p_status = 'suggested' then null else auth.uid() end,
         decided_at = case when p_status = 'suggested' then null else now() end
   where id = p_id;
end $$;
revoke all on function public.decide_galaxy_suggestion(uuid, text) from public, anon;
grant execute on function public.decide_galaxy_suggestion(uuid, text) to authenticated;
