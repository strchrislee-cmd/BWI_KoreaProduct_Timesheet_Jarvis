-- 0036 (2026-12-04) TimeLog 수정 제안: the person answers with a reason (why they declined, or why only some
-- lines), the author sees it and can ask again — the lines that were not applied, with a reason of their own —
-- and the author's answered proposals are unread until they open them (Home 새로운 소식 → TimeLog수정제안).
-- 잔여휴가: admins and L3s set, in the Org Chart, each person's remaining leave on a day (기준일); the app takes
-- off the Annual leave / half days put in the Calendar after that day. Everyone may read it.
-- Run once (after 0014 and 0035); safe to run again.

-- ── Correction proposals ────────────────────────────────────────────────────
alter table public.correction_proposals add column if not exists answer_note text not null default '';
alter table public.correction_proposals drop constraint if exists correction_proposals_answer_note_check;
alter table public.correction_proposals add constraint correction_proposals_answer_note_check check (length(answer_note) <= 1000);
-- asked again: the proposal this one repeats (once per proposal)
alter table public.correction_proposals add column if not exists resent_from uuid references public.correction_proposals (id) on delete set null;
create unique index if not exists correction_proposals_resent_from_idx on public.correction_proposals (resent_from) where resent_from is not null;
-- when the author opened the answer (the answers before this change count as read)
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'correction_proposals' and column_name = 'author_read_at') then
    alter table public.correction_proposals add column author_read_at timestamptz;
    update public.correction_proposals set author_read_at = coalesce(answered_at, now()) where status = 'answered';
  end if;
end $$;

-- asking again: your own answered proposal to the same person
create or replace function public.can_resend_proposal(p_from uuid, p_owner uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.correction_proposals o
                  where o.id = p_from and o.author_id = auth.uid() and o.owner_id = p_owner and o.status = 'answered')
$$;
revoke all on function public.can_resend_proposal(uuid, uuid) from public, anon;
grant execute on function public.can_resend_proposal(uuid, uuid) to authenticated;

-- a new proposal (asked again: only of your own answered proposal to the same person)
drop policy if exists proposals_insert on public.correction_proposals;
create policy proposals_insert on public.correction_proposals for insert to authenticated
  with check (author_id = auth.uid() and status = 'open' and applied is null and answered_at is null
              and answer_note = '' and author_read_at is null
              and public.can_propose(auth.uid(), owner_id)
              and (resent_from is null or public.can_resend_proposal(resent_from, owner_id)));

-- the person it was sent to answers once: which items they applied, and (now) why
drop function if exists public.answer_proposal(uuid, integer[]);
create or replace function public.answer_proposal(p_id uuid, p_applied integer[], p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.correction_proposals%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
begin
  select * into v from public.correction_proposals where id = p_id for update;
  if not found or v.owner_id is distinct from auth.uid() then
    raise exception 'only the person it was sent to can answer' using errcode = '42501';
  end if;
  if v.status <> 'open' then
    raise exception 'this proposal has already been answered' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(coalesce(p_applied, '{}')) i where i < 0 or i >= jsonb_array_length(v.items)) then
    raise exception 'unknown item' using errcode = '22023';
  end if;
  if char_length(v_note) > 1000 then
    raise exception '사유가 너무 깁니다' using errcode = '22023';
  end if;
  update public.correction_proposals
     set status = 'answered', applied = coalesce(p_applied, '{}'), answer_note = v_note, answered_at = now()
   where id = p_id;
end $$;

-- the author has read the answers
create or replace function public.mark_proposals_read(p_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update public.correction_proposals set author_read_at = now()
   where id = any (p_ids) and author_id = auth.uid() and status = 'answered' and author_read_at is null
$$;

revoke all on function public.answer_proposal(uuid, integer[], text), public.mark_proposals_read(uuid[]) from public, anon;
grant execute on function public.answer_proposal(uuid, integer[], text), public.mark_proposals_read(uuid[]) to authenticated, service_role;

-- ── 잔여휴가 ─────────────────────────────────────────────────────────────────
create table if not exists public.leave_balances (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- the remaining days on base_date (leave after that day is taken off by the app)
  base_date date not null,
  base_days numeric(6, 2) not null check (base_days between -99 and 999),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.leave_balances enable row level security;
drop policy if exists leave_balances_select on public.leave_balances;
create policy leave_balances_select on public.leave_balances for select to authenticated using (true);
revoke all on public.leave_balances from anon, authenticated;
grant select on public.leave_balances to authenticated;
grant select, insert, update, delete on public.leave_balances to service_role;

-- admins and L3s set (or with p_days null clear) someone's remaining leave
create or replace function public.set_leave_balance(p_user uuid, p_date date, p_days numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.current_app_role() = 'l3') then
    raise exception 'only admins and L3s set remaining leave' using errcode = '42501';
  end if;
  if p_days is null then
    delete from public.leave_balances where user_id = p_user;
    return;
  end if;
  if p_date is null then
    raise exception '기준일을 넣어 주세요' using errcode = '22023';
  end if;
  insert into public.leave_balances (user_id, base_date, base_days, updated_by, updated_at)
  values (p_user, p_date, p_days, auth.uid(), now())
  on conflict (user_id) do update set base_date = excluded.base_date, base_days = excluded.base_days, updated_by = excluded.updated_by, updated_at = now();
end $$;

revoke all on function public.set_leave_balance(uuid, date, numeric) from public, anon;
grant execute on function public.set_leave_balance(uuid, date, numeric) to authenticated;
