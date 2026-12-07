-- 0038 (2026-12-07)
-- Calendar 일정 수정: Upcoming's "…" → 일정 수정. The people who may delete a leave may now change it too — the
--   person, whoever put it in (0032), an admin (before: the person and admins only). Whose leave it is, who put it in
--   and when stay; the 새로운 소식 (업무: 일정 등록) follows the new kind, dates and reason.
-- Run once (after 0037); safe to run again.

drop policy if exists leave_update on public.leave_requests;
create policy leave_update on public.leave_requests for update to authenticated
  using (user_id = auth.uid() or created_by = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or created_by = auth.uid() or public.is_admin());

-- an edit keeps whose leave it is, who put it in and when
create or replace function public.leave_requests_keep() returns trigger language plpgsql as $$
begin
  new.user_id := old.user_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  return new;
end $$;
drop trigger if exists leave_requests_keep on public.leave_requests;
create trigger leave_requests_keep before update on public.leave_requests
  for each row execute function public.leave_requests_keep();

-- 새로운 소식 (0032), now also on an edit: the person · the kind, the dates · the reason
create or replace function public.leave_requests_news() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t text;
  who text;
  kind_label text;
  line text;
begin
  if tg_op = 'DELETE' then
    delete from public.team_news where ref_id = old.id and kind = 'leave';
    return old;
  end if;
  if new.created_by is null or new.created_by = new.user_id then
    return new;
  end if;
  who := (select name from public.profiles where id = new.user_id);
  kind_label := case new.leave_type
    when 'annual' then 'Annual leave' when 'half_am' then 'Half-day AM' when 'half_pm' then 'Half-day PM'
    when 'sick' then 'Sick leave' when 'company' then 'Company leave' when 'biz_trip' then 'Business trip'
    when 'parental' then 'Parental leave' when 'gemba_walk' then 'Gemba walk' else new.leave_type::text end;
  line := to_char(new.start_date, 'MM/DD') || case when new.end_date <> new.start_date then '–' || to_char(new.end_date, 'MM/DD') else '' end
    || case when btrim(new.note) <> '' then ' · ' || new.note else '' end;
  if tg_op = 'UPDATE' then
    update public.team_news set title = coalesce(who, '') || ' · ' || kind_label, detail = line
      where ref_id = new.id and kind = 'leave';
    return new;
  end if;
  t := public.team_of(new.user_id);
  if t is null then
    return new;
  end if;
  insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id)
  values ('work', 'leave', t, new.created_by, coalesce(who, '') || ' · ' || kind_label, line, new.id);
  return new;
end $$;
drop trigger if exists leave_requests_news on public.leave_requests;
create trigger leave_requests_news after insert or update or delete on public.leave_requests
  for each row execute function public.leave_requests_news();
revoke all on function public.leave_requests_news() from public, anon, authenticated;
