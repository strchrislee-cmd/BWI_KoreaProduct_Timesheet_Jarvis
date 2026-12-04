-- 0035 카드의 Project · Type 바꾸기 (2026-12-04): in 카드 상세, your own card moves to another Project · Type —
-- every task row in it and their Daily Log half hours (the same rows rename_task() in 0019 changes). A task
-- that already exists there (same Task name) takes the moved one in (its moves and requests go along). A row
-- that changes project gets the next Task ID number of the new project. Merges (0025) that the moved card was
-- part of are undone (its rows now sit together under the new Project · Type).
create or replace function public.retag_tasks(p_cards uuid[], p_project uuid, p_label text, p_type uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.kanban_cards;
  t public.kanban_cards;
  v_label text := btrim(coalesce(p_label, ''));
  v_no integer;
begin
  if p_project is null or not exists (select 1 from public.group_projects where id = p_project and status = 'active' and not hidden) then
    raise exception '고를 수 있는 프로젝트가 아닙니다';
  end if;
  if char_length(v_label) > 200 then
    raise exception 'Project 이름이 너무 깁니다';
  end if;
  if exists (select 1 from public.kanban_cards where id = any (p_cards) and user_id <> auth.uid()) or auth.uid() is null then
    raise exception 'only your own cards are changed' using errcode = '42501';
  end if;

  for r in select * from public.kanban_cards where id = any (p_cards) and user_id = auth.uid() order by created_at, id for update loop
    if r.group_project_id is not distinct from p_project and r.work_type_id is not distinct from p_type then
      continue;
    end if;

    -- the merges this card was in (as the merged card or the one merged into)
    update public.kanban_merges m set undone_at = now()
    where m.user_id = r.user_id and m.undone_at is null
      and m.group_project_id is not distinct from r.group_project_id
      and m.label = (case when r.group_project_id is null then btrim(r.label) else '' end)
      and (m.from_type is not distinct from r.work_type_id or m.to_type is not distinct from r.work_type_id);

    update public.time_slots s set group_project_id = p_project, label = v_label, work_type_id = p_type
    where s.user_id = r.user_id and s.kind = 'work'
      and s.group_project_id is not distinct from r.group_project_id
      and (r.group_project_id is not null or btrim(s.label) = btrim(r.label))
      and s.work_type_id is not distinct from r.work_type_id
      and btrim(s.description) = btrim(r.description);

    select * into t from public.kanban_cards k
    where k.user_id = r.user_id and k.id <> r.id
      and k.group_project_id = p_project
      and k.work_type_id is not distinct from p_type
      and btrim(k.description) = btrim(r.description)
    limit 1;

    if t.id is null then
      v_no := r.project_no;
      if r.group_project_id is distinct from p_project then
        perform pg_advisory_xact_lock(hashtext('kanban_project_no:' || p_project::text));
        select coalesce(max(project_no), 0) + 1 into v_no from public.kanban_cards where group_project_id = p_project;
      end if;
      update public.kanban_cards
      set group_project_id = p_project, label = '', work_type_id = p_type, project_no = v_no, updated_at = now()
      where id = r.id;
    else
      -- the task there takes this one in: its moves and requests; Doing if this one was; shown again if this one was
      update public.kanban_moves set card_id = t.id where card_id = r.id;
      update public.work_requests set card_id = t.id where card_id = r.id;
      update public.kanban_cards
      set status = case when r.status = 'doing' then 'doing'::public.kanban_status else status end,
          deleted_at = case when r.deleted_at is null then null else deleted_at end,
          updated_at = now()
      where id = t.id;
      delete from public.kanban_cards where id = r.id;
    end if;
  end loop;
end $$;

revoke all on function public.retag_tasks(uuid[], uuid, text, uuid) from public, anon;
grant execute on function public.retag_tasks(uuid[], uuid, text, uuid) to authenticated;

-- 0029: a card's 업무 news say its place again when its project changes too
drop trigger if exists kanban_cards_news on public.kanban_cards;
create trigger kanban_cards_news after update of description, work_type_id, label, group_project_id on public.kanban_cards
  for each row execute function public.kanban_cards_news();
