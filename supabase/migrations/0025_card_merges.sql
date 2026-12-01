-- 2026-12-01 · Daily Kanban: 다른 카드와 합치기. A card is one Project · Type of one person; two cards of the
-- same project (e.g. its Type changed from 개발-신규 to 지원-생산 on the way) can be merged so the board, the
-- card detail and Home 업무 기록 show them as one card. Nothing else changes: the Daily Log keeps each
-- half hour's Type and the card rows stay, so the project's history still shows the card of each Type and
-- when it was merged. A merge is kept as a record; undoing it keeps the record too (undone_at).
-- Run once in the Supabase SQL Editor (after 0012); safe to run again.

create table if not exists public.kanban_merges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- the project both cards are on (null: cards with project text that is not mapped, then `label`)
  group_project_id uuid references public.group_projects (id) on delete cascade,
  label text not null default '',
  -- the card merged (its Type) → the card it is shown as (its Type); null = no Type
  from_type uuid references public.work_types (id) on delete cascade,
  to_type uuid references public.work_types (id) on delete cascade,
  merged_at timestamptz not null default now(),
  undone_at timestamptz,
  check (from_type is distinct from to_type)
);
-- a card is merged into one card at a time
create unique index if not exists kanban_merges_active on public.kanban_merges (
  user_id, coalesce(group_project_id::text, ''), label, coalesce(from_type::text, '')
) where undone_at is null;

alter table public.kanban_merges enable row level security;
-- read like the cards (yourself and the people you may see); written only through the functions below
drop policy if exists kanban_merges_select on public.kanban_merges;
create policy kanban_merges_select on public.kanban_merges for select to authenticated
  using (user_id in (select public.visible_user_ids()));

-- merge my card (any task row of it) into another card of mine on the same project
create or replace function public.merge_kanban_cards(p_from uuid, p_to uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  a public.kanban_cards;
  b public.kanban_cards;
  v_label text;
  v_id uuid;
begin
  select * into a from public.kanban_cards where id = p_from;
  select * into b from public.kanban_cards where id = p_to;
  if a.id is null or b.id is null or a.user_id <> auth.uid() or b.user_id <> auth.uid() then
    raise exception 'only your own cards are merged' using errcode = '42501';
  end if;
  if a.group_project_id is distinct from b.group_project_id
     or (a.group_project_id is null and btrim(a.label) <> btrim(b.label)) then
    raise exception '같은 프로젝트의 카드끼리만 합칠 수 있습니다';
  end if;
  if a.work_type_id is not distinct from b.work_type_id then
    raise exception '같은 카드입니다';
  end if;
  v_label := case when a.group_project_id is null then btrim(a.label) else '' end;
  if exists (
    select 1 from public.kanban_merges m
    where m.user_id = a.user_id and m.undone_at is null
      and m.group_project_id is not distinct from a.group_project_id and m.label = v_label
      and m.from_type is not distinct from b.work_type_id
  ) then
    raise exception '그 카드는 이미 다른 카드에 합쳐졌습니다';
  end if;
  insert into public.kanban_merges (user_id, group_project_id, label, from_type, to_type)
  values (a.user_id, a.group_project_id, v_label, a.work_type_id, b.work_type_id)
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception '이 카드는 이미 다른 카드에 합쳐졌습니다';
end $$;

-- undo a merge of mine (the record stays, with when it was undone)
create or replace function public.undo_kanban_merge(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.kanban_merges set undone_at = now()
  where id = p_id and user_id = auth.uid() and undone_at is null;
  if not found then
    raise exception 'only your own merges are undone' using errcode = '42501';
  end if;
end $$;

revoke all on function public.merge_kanban_cards(uuid, uuid) from public, anon;
grant execute on function public.merge_kanban_cards(uuid, uuid) to authenticated;
revoke all on function public.undo_kanban_merge(uuid) from public, anon;
grant execute on function public.undo_kanban_merge(uuid) to authenticated;
