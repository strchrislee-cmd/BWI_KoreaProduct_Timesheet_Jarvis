-- 읽기용 · 실행하지 마세요 (for reading only, do not run).
-- supabase/migrations 0001~ 를 차례로 적용한 뒤의 public · private 스키마 (pg_dump --schema-only, 로컬 테스트 DB).
-- 새 DB는 이 파일이 아니라 migrations를 순서대로 적용해서 만듭니다. Supabase 전용인 0023 · 0045(pg_cron 예약) ·
-- 0028 · 0043(Storage 버킷)은 로컬 테스트 DB에 없어서 빠져 있습니다. 다시 만들기: SNAPSHOT=1 npm run test:db

--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: private; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA private;


--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: app_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.app_role AS ENUM (
    'admin',
    'l1',
    'l2',
    'l3'
);


--
-- Name: invite_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.invite_status AS ENUM (
    'pending',
    'accepted',
    'revoked'
);


--
-- Name: kanban_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.kanban_status AS ENUM (
    'backlog',
    'todo',
    'wait',
    'doing',
    'donecheck',
    'done',
    'repeat'
);


--
-- Name: leave_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.leave_type AS ENUM (
    'annual',
    'half_am',
    'half_pm',
    'company',
    'biz_trip',
    'sick',
    'parental',
    'gemba_walk'
);


--
-- Name: project_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.project_kind AS ENUM (
    'project',
    'timelog',
    'local_section'
);


--
-- Name: project_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.project_status AS ENUM (
    'active',
    'missing'
);


--
-- Name: slot_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.slot_kind AS ENUM (
    'work',
    'nonwork'
);


--
-- Name: add_group_project(text, text, public.project_kind, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.add_group_project(p_name text, p_code text, p_kind public.project_kind, p_scope text DEFAULT 'all'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_role text := public.current_app_role()::text;
  v public.group_projects%rowtype;
  v_id uuid;
begin
  if auth.uid() is null or v_role is null then
    raise exception 'sign in to add projects' using errcode = '42501';
  end if;
  if coalesce(p_scope, '') not in ('me', 'below', 'all') then
    raise exception 'scope is me, below or all' using errcode = '22023';
  end if;
  if p_scope = 'all' and v_role not in ('admin', 'l3') then
    raise exception 'only admins and L3s add a project for everyone (전체); choose 나만 or 하위 조직' using errcode = '42501';
  end if;
  if v_name = '' then
    raise exception 'project name is required' using errcode = '22023';
  end if;
  select * into v from public.group_projects where name_key = public.project_name_key(v_name) limit 1;
  if found then
    if v.hidden then
      raise exception '삭제된 항목에 같은 이름이 있습니다: % (admin·L3가 되돌릴 수 있습니다)', v_name using errcode = '23505';
    elsif public.can_read_project(v.id, v.scope, v.scope_owner, v.created_by) then
      raise exception '이미 있는 프로젝트입니다: %', v_name using errcode = '23505';
    end if;
    raise exception '같은 이름의 프로젝트가 다른 조직에 있습니다: % (다른 이름을 쓰거나 그 조직에 공개를 부탁하세요)', v_name using errcode = '23505';
  end if;
  insert into public.group_projects (name, code, kind, manual, sort_order, scope, scope_owner, created_by)
  values (v_name, nullif(btrim(coalesce(p_code, '')), ''), p_kind, true,
          coalesce((select max(sort_order) from public.group_projects where kind = p_kind), 0) + 1,
          p_scope, case when p_scope = 'all' then null else auth.uid() end, auth.uid())
  returning id into v_id;
  return v_id;
end $$;


--
-- Name: ai_begin(uuid, uuid, date, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ai_begin(p_user uuid, p_owner uuid, p_work_date date, p_model text, p_limit integer) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_id bigint;
begin
  if coalesce(public.request_role(), '') <> 'service_role' then
    raise exception 'only the server records AI use' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 7014));
  if (select count(*) from public.ai_usage
       where user_id = p_user
         and created_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')) >= p_limit then
    return null;
  end if;
  insert into public.ai_usage (user_id, owner_id, work_date, model) values (p_user, p_owner, p_work_date, p_model)
  returning id into v_id;
  return v_id;
end $$;


--
-- Name: ai_key_hint(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ai_key_hint() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
  select case when public.is_admin() then (select '…' || right(api_key, 4) from private.ai_settings where id = 1) end
$$;


--
-- Name: answer_proposal(uuid, integer[], text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.answer_proposal(p_id uuid, p_applied integer[], p_note text DEFAULT ''::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: answer_request(uuid, text, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.answer_request(p_id uuid, p_status text, p_answer text, p_card uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r public.work_requests;
begin
  select * into r from public.work_requests where id = p_id for update;
  if r.id is null or r.to_id <> auth.uid() then
    raise exception 'only the person asked answers' using errcode = '42501';
  end if;
  if p_status not in ('accepted', 'scheduled', 'deferred') then
    raise exception 'an answer is accepted, scheduled or deferred';
  end if;
  if not (r.status = 'open' or (r.status = 'deferred' and p_status in ('accepted', 'scheduled')) or (r.status = 'scheduled' and p_status = 'accepted')) then
    raise exception 'this request was already answered (%)', r.status;
  end if;
  if p_card is not null and not exists (select 1 from public.kanban_cards c where c.id = p_card and c.user_id = auth.uid()) then
    raise exception 'the card must be your own' using errcode = '42501';
  end if;
  update public.work_requests
    set status = p_status, answer = coalesce(btrim(p_answer), ''), answered_at = now(), card_id = coalesce(p_card, card_id)
    where id = p_id;
end $$;


--
-- Name: apply_master_import(text, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_master_import(p_file_name text, p_source text, p_content_hash text, p_rows jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_import_id uuid;
  v_existing uuid;
  v_baseline boolean;
  v_row jsonb;
  v_idx integer := 0;
  v_match uuid;
  v_added integer := 0;
  v_missing integer := 0;
  v_added_names text[] := '{}';
  v_seen uuid[] := '{}';
begin
  -- admins, or the service role (Vercel /api/ingest). The anonymous API role has no user either,
  -- so "no user" alone is not enough (it was, before 0010).
  if not public.is_admin() and coalesce(public.request_role(), '') <> 'service_role' then
    raise exception 'only admins can import the master sheet' using errcode = '42501';
  end if;

  select id into v_existing from public.master_imports where content_hash = p_content_hash;
  if found then
    return jsonb_build_object('status', 'duplicate', 'import_id', v_existing);
  end if;

  select not exists (select 1 from public.master_imports) into v_baseline;
  insert into public.master_imports (file_name, source, content_hash, uploaded_by, is_baseline)
  values (p_file_name, p_source, p_content_hash, auth.uid(), v_baseline)
  returning id into v_import_id;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_idx := v_idx + 1;
    v_match := null;

    if nullif(v_row ->> 'code', '') is not null then
      select id into v_match from public.group_projects
       where kind <> 'local_section' and upper(code) = upper(v_row ->> 'code')
         and not (id = any (v_seen))
       limit 1;
    end if;
    if v_match is null then
      select id into v_match from public.group_projects
       where kind <> 'local_section' and name_key = public.project_name_key(v_row ->> 'name')
         and not (id = any (v_seen))
       limit 1;
    end if;
    if v_match is null then
      select id into v_match from public.group_projects
       where kind <> 'local_section' and sheet_name_key = public.project_name_key(v_row ->> 'name')
         and not (id = any (v_seen))
       limit 1;
    end if;

    if v_match is null then
      insert into public.group_projects (code, name, kind, sort_order, first_seen_import_id, last_seen_import_id)
      values (nullif(v_row ->> 'code', ''), v_row ->> 'name', (v_row ->> 'kind')::public.project_kind,
              v_idx, v_import_id, v_import_id)
      returning id into v_match;
      v_added := v_added + 1;
      v_added_names := v_added_names || (v_row ->> 'name');
    else
      update public.group_projects
         set name = case when sheet_name is null then v_row ->> 'name' else name end,
             sheet_name = case when sheet_name is null then null else v_row ->> 'name' end,
             code = coalesce(nullif(v_row ->> 'code', ''), code),
             sort_order = v_idx,
             status = 'active',
             manual = false,
             last_seen_import_id = v_import_id
       where id = v_match;
    end if;
    v_seen := v_seen || v_match;
  end loop;

  update public.group_projects set status = 'missing'
   where kind <> 'local_section' and status <> 'missing' and not manual and not (id = any (v_seen));
  get diagnostics v_missing = row_count;

  update public.master_imports
     set total_count = v_idx, added_count = v_added, missing_count = v_missing
   where id = v_import_id;

  return jsonb_build_object(
    'status', 'imported', 'import_id', v_import_id, 'is_baseline', v_baseline,
    'total', v_idx, 'added', v_added, 'added_names', to_jsonb(v_added_names), 'missing', v_missing);
end $$;


--
-- Name: board_post_reads(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.board_post_reads(p_post uuid) RETURNS TABLE(user_id uuid, read_at timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.can_check_board_reads(p_post) then
    raise exception 'only the author, admins and L3s see who has read a notice' using errcode = '42501';
  end if;
  return query select r.user_id, r.read_at from public.board_reads r where r.post_id = p_post order by r.read_at;
end $$;


--
-- Name: board_posts_edit_log(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.board_posts_edit_log() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: board_posts_keep(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.board_posts_keep() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.author_id := old.author_id;
  new.created_at := old.created_at;
  if current_setting('board.renotify', true) is distinct from 'on' then
    new.renotified_at := old.renotified_at;
  end if;
  if current_setting('board.pinning', true) is distinct from 'on' and current_setting('board.renotify', true) is distinct from 'on' then
    new.pinned := old.pinned;
    new.updated_at := now();
  end if;
  return new;
end $$;


--
-- Name: board_posts_news(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.board_posts_news() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if tg_op = 'DELETE' then
    delete from public.team_news where ref_id = old.id and kind = 'notice';
    return old;
  end if;
  if '공지사항' = any (new.tags) then
    insert into public.team_news (tab, kind, team, actor_id, title, ref_id) values ('team', 'notice', null, new.author_id, new.title, new.id);
  end if;
  return new;
end $$;


--
-- Name: can_check_board_reads(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_check_board_reads(p_post uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.board_posts p
                  where p.id = p_post and '공지사항' = any (p.tags)
                    and (p.author_id = auth.uid() or public.is_admin() or public.current_app_role() = 'l3'))
$$;


--
-- Name: can_delete_project(text, uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_delete_project(p_scope text, p_owner uuid, p_creator uuid, p_system_key text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.is_admin()
      or (p_system_key is null and public.current_app_role() = 'l3' and p_scope <> 'all'
          and (public.is_at_or_below(p_owner, auth.uid()) or public.is_at_or_below(p_creator, auth.uid())))
$$;


--
-- Name: can_edit_project(text, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_edit_project(p_scope text, p_owner uuid, p_creator uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.current_app_role() = 'l3'
      or public.can_manage_project(p_scope, p_owner, p_creator)
      or (p_scope <> 'all' and p_creator = auth.uid())
$$;


--
-- Name: can_manage_project(text, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_manage_project(p_scope text, p_owner uuid, p_creator uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.is_admin()
      or (p_scope <> 'all' and auth.uid() is not null
          and (public.is_at_or_below(p_owner, auth.uid()) or (p_owner is null and p_creator = auth.uid())))
$$;


--
-- Name: can_propose(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_propose(p_author uuid, p_owner uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with recursive
    below (id) as (
      select p.id from public.profiles p where p.manager_id = p_author
      union
      select p.id from public.profiles p join below b on p.manager_id = b.id
    ),
    rank_of (role, n) as (values ('l1'::public.app_role, 1), ('l2', 2), ('l3', 3), ('admin', 4))
  select p_author is distinct from p_owner and (
    exists (select 1 from public.profiles a where a.id = p_author and a.role = 'admin')
    or exists (
      select 1 from below b
        join public.profiles o on o.id = b.id
        join rank_of ro on ro.role = o.role
        cross join public.profiles a
        join rank_of ra on ra.role = a.role
       where o.id = p_owner and a.id = p_author and ra.n > ro.n
    )
  )
$$;


--
-- Name: can_read_project(uuid, text, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_read_project(p_id uuid, p_scope text, p_owner uuid, p_creator uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me uuid := auth.uid();
begin
  if p_scope = 'all' or public.is_admin() then return true; end if;
  if me is null then return false; end if;
  if p_owner = me or p_creator = me then return true; end if;
  if p_scope = 'below' and public.is_at_or_below(me, p_owner) then return true; end if;
  if public.is_at_or_below(p_owner, me) or public.is_at_or_below(p_creator, me) then return true; end if;
  return exists (select 1 from public.time_slots s where s.group_project_id = p_id and s.user_id in (select public.visible_user_ids()))
      or exists (select 1 from public.kanban_cards k where k.group_project_id = p_id and k.user_id in (select public.visible_user_ids()))
      or exists (select 1 from public.work_requests r where r.group_project_id = p_id and (r.from_id = me or r.to_id = me));
end $$;


--
-- Name: can_resend_proposal(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_resend_proposal(p_from uuid, p_owner uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.correction_proposals o
                  where o.id = p_from and o.author_id = auth.uid() and o.owner_id = p_owner and o.status = 'answered')
$$;


--
-- Name: cancel_request(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_request(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r public.work_requests;
begin
  select * into r from public.work_requests where id = p_id for update;
  if r.id is null or r.from_id <> auth.uid() then
    raise exception 'only the sender cancels a request' using errcode = '42501';
  end if;
  if r.status in ('done', 'cancelled') then
    raise exception 'this request is already %', r.status;
  end if;
  update public.work_requests set status = 'cancelled' where id = p_id;
end $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: kanban_cards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kanban_cards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    group_project_id uuid,
    label text DEFAULT ''::text NOT NULL,
    work_type_id uuid,
    description text DEFAULT ''::text NOT NULL,
    status public.kanban_status DEFAULT 'backlog'::public.kanban_status NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    done_at timestamp with time zone,
    task_no bigint NOT NULL,
    project_no integer,
    deleted_at timestamp with time zone,
    repeat boolean DEFAULT false NOT NULL,
    CONSTRAINT kanban_cards_check CHECK (((group_project_id IS NOT NULL) OR (btrim(label) <> ''::text) OR (btrim(description) <> ''::text)))
);


--
-- Name: card_place(public.kanban_cards); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.card_place(c public.kanban_cards) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select name from public.group_projects where id = c.group_project_id), nullif(btrim(c.label), ''), '프로젝트 없음')
    || coalesce(' · ' || (select name from public.work_types where id = c.work_type_id), '')
$$;


--
-- Name: close_request(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.close_request(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r public.work_requests;
begin
  select * into r from public.work_requests where id = p_id for update;
  if r.id is null or auth.uid() not in (r.from_id, r.to_id) then
    raise exception 'only the two people close a request' using errcode = '42501';
  end if;
  if r.status not in ('accepted', 'scheduled') then
    raise exception 'only an accepted or scheduled request is closed (%)', r.status;
  end if;
  update public.work_requests set status = 'done' where id = p_id;
end $$;


--
-- Name: current_app_role(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_app_role() RETURNS public.app_role
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select role from public.profiles where id = auth.uid()
$$;


--
-- Name: decide_access_request(uuid, boolean, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.decide_access_request(p_id uuid, p_approve boolean, p_hours integer DEFAULT NULL::integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v public.access_requests%rowtype;
begin
  select * into v from public.access_requests where id = p_id for update;
  if not found or v.owner_id is distinct from auth.uid() then
    raise exception 'only the person who was asked can answer this request' using errcode = '42501';
  end if;
  if v.status <> 'pending' then
    raise exception 'this request has already been answered' using errcode = '22023';
  end if;
  if p_approve and coalesce(p_hours, 0) not in (1, 24, 168) then
    raise exception 'approve for 1 hour, 1 day or 1 week' using errcode = '22023';
  end if;
  update public.access_requests
     set status = case when p_approve then 'approved' else 'denied' end,
         decided_at = now(),
         expires_at = case when p_approve then now() + make_interval(hours => p_hours) end
   where id = p_id;
end $$;


--
-- Name: decide_galaxy_suggestion(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.decide_galaxy_suggestion(p_id uuid, p_status text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: decide_project_share(uuid, boolean, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.decide_project_share(p_id uuid, p_approve boolean, p_all boolean DEFAULT false) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r public.project_share_requests%rowtype;
begin
  select * into r from public.project_share_requests where id = p_id for update;
  if not found or not (r.approver_id = auth.uid() or public.is_admin()) then
    raise exception 'only the person who was asked (or an admin) answers this request' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'this request has already been answered' using errcode = '22023';
  end if;
  if p_approve and p_all and coalesce(public.current_app_role()::text, '') not in ('admin', 'l3') then
    raise exception 'only admins and L3s open a project to everyone' using errcode = '42501';
  end if;
  if p_approve then
    update public.group_projects
       set scope = case when p_all then 'all' else 'below' end,
           scope_owner = case when p_all then null else auth.uid() end
     where id = r.group_project_id and scope <> 'all';
  end if;
  update public.project_share_requests
     set status = case when p_approve then 'approved' else 'denied' end,
         result_scope = case when not p_approve then null when p_all then 'all' else 'below' end,
         decided_by = auth.uid(), decided_at = now()
   where id = p_id;
end $$;


--
-- Name: default_id_code(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.default_id_code(p_name text, p_kind text, p_system_key text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  select case
    when p_system_key = 'general' then 'GEN'
    when p_system_key = 'meeting' then 'MTG'
    when p_name ~ '^\s*[0-9]{2,6}\s*-' then substring(p_name from '^\s*([0-9]{2,6})')
    else coalesce(nullif(left(upper(regexp_replace(
      case when p_kind = 'timelog' then regexp_replace(p_name, '^00\.?\s*Timelog\s*-+\s*', '', 'i') else p_name end,
      '[^A-Za-z0-9]', '', 'g')), 4), ''), 'PRJ')
  end
$$;


--
-- Name: delete_push_subscription(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delete_push_subscription(p_endpoint text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;


--
-- Name: get_ai_key(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_ai_key() RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
begin
  if coalesce(public.request_role(), '') <> 'service_role' then
    raise exception 'only the server reads the AI key' using errcode = '42501';
  end if;
  return (select api_key from private.ai_settings where id = 1);
end $$;


--
-- Name: get_push_setting(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_push_setting(p_key text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select value from private.push_settings where key = p_key
$$;


--
-- Name: get_teams_webhook(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_teams_webhook() RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
begin
  if coalesce(public.request_role(), '') <> 'service_role' then
    raise exception 'only the server reads the Teams address' using errcode = '42501';
  end if;
  return (select webhook_url from private.teams_settings where id = 1);
end $$;


--
-- Name: group_projects_id_code(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.group_projects_id_code() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.id_code is null then
    perform pg_advisory_xact_lock(hashtext('group_projects_id_code'));
    new.id_code := public.unique_id_code(public.default_id_code(new.name, new.kind::text, new.system_key));
  end if;
  return new;
end $$;


--
-- Name: group_projects_log_hidden(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.group_projects_log_hidden() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not old.hidden and new.hidden then
    insert into public.project_deletions (group_project_id, name, id_code, kind, scope, scope_owner, created_by, deleted_by)
    values (new.id, new.name, new.id_code, new.kind, new.scope, new.scope_owner, new.created_by, auth.uid());
  elsif old.hidden and not new.hidden then
    update public.project_deletions set restored_by = auth.uid(), restored_at = now()
     where id = (select d.id from public.project_deletions d
                  where d.group_project_id = new.id and d.restored_at is null
                  order by d.deleted_at desc limit 1);
  end if;
  return null;
end $$;


--
-- Name: group_projects_scope_rules(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.group_projects_scope_rules() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if tg_op = 'UPDATE' and old.manual and not new.manual then
    new.scope := 'all';
  end if;
  if new.scope = 'all' then
    new.scope_owner := null;
  end if;
  return new;
end $$;


--
-- Name: guard_profile_update(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_profile_update() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is not null and not public.is_admin()
     and (new.role is distinct from old.role
          or new.can_export is distinct from old.can_export
          or new.email is distinct from old.email
          or new.manager_id is distinct from old.manager_id
          or new.team is distinct from old.team
          or new.job_title is distinct from old.job_title) then
    raise exception 'only admins can change role, export permission, e-mail, manager, team or job title' using errcode = '42501';
  end if;

  if old.role = 'admin' and new.role <> 'admin'
     and not exists (select 1 from public.profiles where role = 'admin' and id <> old.id) then
    raise exception 'cannot remove the last admin' using errcode = '42501';
  end if;

  if new.manager_id is not null and new.manager_id is distinct from old.manager_id then
    if new.manager_id = new.id
       or exists (
         with recursive up (id) as (
           select new.manager_id
           union
           select p.manager_id from public.profiles p join up on p.id = up.id where p.manager_id is not null
         )
         select 1 from up where id = new.id
       ) then
      raise exception 'the reporting line cannot loop back to this person' using errcode = '22023';
    end if;
  end if;

  new.updated_at := now();
  return new;
end $$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_first boolean;
  v_inv public.invitations%rowtype;
begin
  select not exists (select 1 from public.profiles) into v_first;
  select * into v_inv from public.invitations
   where lower(email) = lower(new.email) and status = 'pending' limit 1;

  if not v_first and v_inv.id is null then
    raise exception 'TimeCrumbs is invite-only: % has no pending invitation', new.email
      using errcode = '42501';
  end if;

  insert into public.profiles (id, email, name, role, can_export)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    case when v_first then 'admin'::public.app_role else v_inv.role end,
    coalesce(v_inv.can_export, true)
  );

  if v_inv.id is not null then
    update public.invitations set status = 'accepted', accepted_at = now() where id = v_inv.id;
  end if;
  return new;
end $$;


--
-- Name: init_push_setting(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.init_push_setting(p_key text, p_value text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  insert into private.push_settings (key, value) values (p_key, p_value) on conflict (key) do nothing;
  return (select value from private.push_settings where key = p_key);
end $$;


--
-- Name: is_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;


--
-- Name: is_at_or_below(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_at_or_below(p_person uuid, p_anchor uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with recursive up (id, depth) as (
    select p_person, 0
    union all
    select p.manager_id, u.depth + 1 from public.profiles p join up u on p.id = u.id
     where p.manager_id is not null and u.depth < 50
  )
  select p_person is not null and p_anchor is not null and exists (select 1 from up where id = p_anchor)
$$;


--
-- Name: kanban_cards_deleted_news(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.kanban_cards_deleted_news() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.team_news where card_id = new.id;
  end if;
  return new;
end $$;


--
-- Name: kanban_cards_news(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.kanban_cards_news() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  update public.team_news set title = coalesce(nullif(btrim(new.description), ''), '(내용 없음)'), detail = public.card_place(new)
  where card_id = new.id and kind = 'start';
  return new;
end $$;


--
-- Name: kanban_cards_project_no(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.kanban_cards_project_no() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.project_no is null then
    perform pg_advisory_xact_lock(hashtext('kanban_project_no:' || coalesce(new.group_project_id::text, '-')));
    select coalesce(max(project_no), 0) + 1 into new.project_no
    from public.kanban_cards where group_project_id is not distinct from new.group_project_id;
  end if;
  return new;
end $$;


--
-- Name: kanban_moves_news(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.kanban_moves_news() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c public.kanban_cards;
  t text;
  k text;
begin
  if new.from_status is null then
    k := 'start';
  elsif new.to_status::text in ('done', 'donecheck') then
    k := new.to_status::text;
  else
    return new;
  end if;
  select * into c from public.kanban_cards where id = new.card_id;
  if not found then
    return new;
  end if;
  t := public.team_of(c.user_id);
  if t is null then
    return new;
  end if;
  -- one news for the same task (Project · Type · Task) within 2 minutes
  if k <> 'start' and exists (
    select 1 from public.team_news n join public.kanban_cards x on x.id = n.card_id
    where n.kind = k and n.actor_id = c.user_id and n.created_at > now() - interval '2 minutes'
      and x.group_project_id is not distinct from c.group_project_id
      and x.work_type_id is not distinct from c.work_type_id
      and (c.group_project_id is not null or btrim(x.label) = btrim(c.label))
      and btrim(x.description) = btrim(c.description)
  ) then
    return new;
  end if;
  insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id, card_id)
  values ('work', k, t, c.user_id, coalesce(nullif(btrim(c.description), ''), '(내용 없음)'), public.card_place(c), c.id, c.id);
  return new;
end $$;


--
-- Name: leave_requests_keep(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.leave_requests_keep() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.user_id := old.user_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  return new;
end $$;


--
-- Name: leave_requests_news(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.leave_requests_news() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: list_team_leave(date, date, uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.list_team_leave(p_from date, p_to date, p_users uuid[]) RETURNS TABLE(id uuid, user_id uuid, leave_type public.leave_type, start_date date, end_date date, hours_per_day numeric, note text, created_at timestamp with time zone, created_by uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select l.id, l.user_id, l.leave_type, l.start_date, l.end_date, l.hours_per_day, l.note, l.created_at, l.created_by
  from public.leave_requests l
  where auth.uid() is not null
    and l.user_id = any (p_users)
    and l.end_date >= p_from
    and l.start_date <= p_to
  order by l.start_date, l.user_id
$$;


--
-- Name: mark_proposals_read(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mark_proposals_read(p_ids uuid[]) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.correction_proposals set author_read_at = now()
   where id = any (p_ids) and author_id = auth.uid() and status = 'answered' and author_read_at is null
$$;


--
-- Name: merge_kanban_cards(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merge_kanban_cards(p_from uuid, p_to uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: moment_tags_ok(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.moment_tags_ok(t text[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
  select coalesce(bool_and(char_length(x) between 1 and 20 and x !~ '[[:space:]#,]'), true) from unnest(t) as x
$$;


--
-- Name: my_team(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.my_team() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select btrim(team) from public.profiles where id = auth.uid()), '')
$$;


--
-- Name: plan_events_keep(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.plan_events_keep() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;


--
-- Name: project_name_key(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.project_name_key(p_name text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  select lower(btrim(regexp_replace(
    regexp_replace(
      regexp_replace(normalize(p_name, NFKC), '[–—]', '-', 'g'),
      '\s*(-+)\s*', '\1', 'g'),
    '\s+', ' ', 'g')))
$$;


--
-- Name: quick_links_keep(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.quick_links_keep() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.user_id := old.user_id;
  if not (old.team is null and coalesce(current_setting('quick_links.sharing', true), '') = 'on') then
    new.team := old.team;
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;


--
-- Name: quick_links_news(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.quick_links_news() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if tg_op = 'DELETE' then
    delete from public.team_news where ref_id = old.id and kind in ('link', 'shared');
    return old;
  end if;
  if tg_op = 'INSERT' and new.team is not null then
    insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id) values ('team', 'link', new.team, new.user_id, new.title, new.description, new.id);
  elsif tg_op = 'UPDATE' and old.team is null and new.team is not null then
    insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id) values ('team', 'shared', new.team, new.user_id, new.title, new.description, new.id);
  end if;
  return new;
end $$;


--
-- Name: remember_sheet_name(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.remember_sheet_name() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if new.sheet_name is null and old.sheet_name is null and new.kind <> 'local_section' and not old.manual
     and public.project_name_key(new.name) is distinct from old.name_key then
    new.sheet_name := old.name;
  end if;
  if new.sheet_name is not null and public.project_name_key(new.sheet_name) = public.project_name_key(new.name) then
    new.sheet_name := null;
  end if;
  return new;
end $$;


--
-- Name: remove_group_project(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.remove_group_project(p_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v public.group_projects%rowtype;
begin
  select * into v from public.group_projects where id = p_id for update;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not public.can_delete_project(v.scope, v.scope_owner, v.created_by, v.system_key) then
    raise exception 'only admins and L3s delete projects (L3: their own organisation''s; a project for everyone and built-in rows: admins)' using errcode = '42501';
  end if;
  if not v.hidden then
    update public.group_projects set hidden = true where id = p_id;
  end if;
  return 'hidden';
end $$;


--
-- Name: remove_work_type(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.remove_work_type(p_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_admin() then
    raise exception 'only admins can remove MID entries' using errcode = '42501';
  end if;
  if not exists (select 1 from public.work_types where id = p_id) then
    raise exception 'MID not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.time_slots where work_type_id = p_id)
     and not exists (select 1 from public.task_templates where work_type_id = p_id) then
    delete from public.work_types where id = p_id;
    return 'deleted';
  end if;
  update public.work_types set hidden = true where id = p_id;
  return 'hidden';
end $$;


--
-- Name: rename_group_project(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rename_group_project(p_id uuid, p_name text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v public.group_projects%rowtype;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  select * into v from public.group_projects where id = p_id for update;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not public.can_edit_project(v.scope, v.scope_owner, v.created_by) then
    raise exception 'only admins (and, for a project that is not everyone''s, its owner, the people above them and its creator) rename it' using errcode = '42501';
  end if;
  if v_name = '' then
    raise exception 'project name is required' using errcode = '22023';
  end if;
  if exists (select 1 from public.group_projects where name_key = public.project_name_key(v_name) and id <> p_id) then
    raise exception '이미 있는 프로젝트입니다: %', v_name using errcode = '23505';
  end if;
  update public.group_projects set name = v_name where id = p_id;
end $$;


--
-- Name: rename_task(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rename_task(p_card uuid, p_description text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r public.kanban_cards;
  t public.kanban_cards;
  v text := btrim(coalesce(p_description, ''));
begin
  if v = '' then
    raise exception 'Task 이름을 입력하세요';
  end if;
  if char_length(v) > 500 then
    raise exception 'Task 이름은 500자까지입니다';
  end if;
  select * into r from public.kanban_cards where id = p_card for update;
  if r.id is null or r.user_id <> auth.uid() then
    raise exception 'only your own tasks are renamed' using errcode = '42501';
  end if;
  if btrim(r.description) = v then
    return r.id;
  end if;

  update public.time_slots s set description = v
  where s.user_id = r.user_id and s.kind = 'work'
    and s.group_project_id is not distinct from r.group_project_id
    and (r.group_project_id is not null or btrim(s.label) = btrim(r.label))
    and s.work_type_id is not distinct from r.work_type_id
    and btrim(s.description) = btrim(r.description);

  select * into t from public.kanban_cards k
  where k.user_id = r.user_id and k.id <> r.id
    and k.group_project_id is not distinct from r.group_project_id
    and (r.group_project_id is not null or btrim(k.label) = btrim(r.label))
    and k.work_type_id is not distinct from r.work_type_id
    and btrim(k.description) = v
  limit 1;

  if t.id is null then
    update public.kanban_cards set description = v, updated_at = now() where id = r.id;
    return r.id;
  end if;

  -- merge: its moves and requests go to the task of that name, which is Doing if this one was
  update public.kanban_moves set card_id = t.id where card_id = r.id;
  update public.work_requests set card_id = t.id where card_id = r.id;
  update public.kanban_cards
  set status = case when r.status = 'doing' then 'doing'::public.kanban_status else status end, updated_at = now()
  where id = t.id;
  delete from public.kanban_cards where id = r.id;
  return t.id;
end $$;


--
-- Name: renotify_board_post(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.renotify_board_post(p_post uuid) RETURNS timestamp with time zone
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_at timestamptz := now();
begin
  if not public.can_check_board_reads(p_post) then
    raise exception 'only the author, admins and L3s send a notice again' using errcode = '42501';
  end if;
  perform set_config('board.renotify', 'on', true);
  update public.board_posts set renotified_at = v_at where id = p_post;
  perform set_config('board.renotify', 'off', true);
  return v_at;
end $$;


--
-- Name: reorder_group_projects(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reorder_group_projects(p_updates jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  u jsonb;
begin
  if not (public.is_admin() or public.current_app_role() = 'l3') then
    raise exception 'only admins and L3s change the order (No) of projects' using errcode = '42501';
  end if;
  for u in select value from jsonb_array_elements(coalesce(p_updates, '[]'::jsonb)) loop
    update public.group_projects set sort_order = (u ->> 'sort_order')::integer where id = (u ->> 'id')::uuid;
  end loop;
end $$;


--
-- Name: request_project_share(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.request_project_share(p_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v public.group_projects%rowtype;
  v_req uuid;
begin
  select * into v from public.group_projects where id = p_id;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if v.scope = 'all' then
    raise exception 'this project is already for everyone' using errcode = '22023';
  end if;
  if v.hidden then
    raise exception 'this project was deleted' using errcode = '22023';
  end if;
  if not public.can_manage_project(v.scope, v.scope_owner, v.created_by) then
    raise exception 'only the project''s owner and the people above them ask to open it' using errcode = '42501';
  end if;
  if coalesce(public.current_app_role()::text, '') in ('admin', 'l3') then
    raise exception 'admins and L3s open it themselves (적용범위 → 전체)' using errcode = '22023';
  end if;
  begin
    insert into public.project_share_requests (group_project_id, requested_by, approver_id)
    values (p_id, auth.uid(), (select manager_id from public.profiles where id = auth.uid()))
    returning id into v_req;
  exception when unique_violation then
    raise exception '이미 공개를 요청했습니다 (답을 기다리는 중)' using errcode = '23505';
  end;
  return v_req;
end $$;


--
-- Name: request_role(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.request_role() RETURNS text
    LANGUAGE sql STABLE
    AS $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
                  nullif(current_setting('request.jwt.claim.role', true), ''))
$$;


--
-- Name: restore_group_project(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.restore_group_project(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v public.group_projects%rowtype;
begin
  select * into v from public.group_projects where id = p_id for update;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not public.can_delete_project(v.scope, v.scope_owner, v.created_by, v.system_key) then
    raise exception 'only admins and L3s restore projects' using errcode = '42501';
  end if;
  if v.hidden then
    update public.group_projects set hidden = false where id = p_id;
  end if;
end $$;


--
-- Name: retag_tasks(uuid[], uuid, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.retag_tasks(p_cards uuid[], p_project uuid, p_label text, p_type uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: same_team(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.same_team(p_user uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(public.team_of(p_user) = public.team_of(auth.uid()), false)
$$;


--
-- Name: save_push_subscription(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text DEFAULT ''::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(coalesce(p_user_agent, ''), 200))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, last_error = null;
end $$;


--
-- Name: set_ai_key(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_ai_key(p_key text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
begin
  if not public.is_admin() then
    raise exception 'only admins can set the AI key' using errcode = '42501';
  end if;
  if p_key is null or btrim(p_key) = '' then
    delete from private.ai_settings;
  else
    insert into private.ai_settings (id, api_key, updated_by, updated_at) values (1, btrim(p_key), auth.uid(), now())
    on conflict (id) do update set api_key = excluded.api_key, updated_by = excluded.updated_by, updated_at = now();
  end if;
end $$;


--
-- Name: set_board_pin(uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_board_pin(p_id uuid, p_pinned boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: set_hire_date(uuid, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_hire_date(p_user uuid, p_hire date) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not (public.is_admin() or public.current_app_role() = 'l3') then
    raise exception 'only admins and L3s set the hire date' using errcode = '42501';
  end if;
  if p_hire is null then
    delete from public.leave_balances where user_id = p_user and base_date is null;
    update public.leave_balances set hire_date = null, updated_by = auth.uid(), updated_at = now() where user_id = p_user;
    return;
  end if;
  if p_hire > current_date + 366 then
    raise exception '입사일이 너무 먼 미래입니다' using errcode = '22023';
  end if;
  insert into public.leave_balances (user_id, hire_date, updated_by, updated_at)
  values (p_user, p_hire, auth.uid(), now())
  on conflict (user_id) do update set hire_date = excluded.hire_date, updated_by = excluded.updated_by, updated_at = now();
end $$;


--
-- Name: set_leave_balance(uuid, date, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_leave_balance(p_user uuid, p_date date, p_days numeric) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not (public.is_admin() or public.current_app_role() = 'l3') then
    raise exception 'only admins and L3s set remaining leave' using errcode = '42501';
  end if;
  if p_days is null then
    delete from public.leave_balances where user_id = p_user and hire_date is null;
    update public.leave_balances set base_date = null, base_days = null, updated_by = auth.uid(), updated_at = now() where user_id = p_user;
    return;
  end if;
  if p_date is null then
    raise exception '기준일을 넣어 주세요' using errcode = '22023';
  end if;
  insert into public.leave_balances (user_id, base_date, base_days, updated_by, updated_at)
  values (p_user, p_date, p_days, auth.uid(), now())
  on conflict (user_id) do update set base_date = excluded.base_date, base_days = excluded.base_days, updated_by = excluded.updated_by, updated_at = now();
end $$;


--
-- Name: set_project_id_code(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_project_id_code(p_id uuid, p_code text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v public.group_projects%rowtype;
begin
  select * into v from public.group_projects where id = p_id for update;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not public.can_edit_project(v.scope, v.scope_owner, v.created_by) then
    raise exception 'only admins (and, for a project that is not everyone''s, its owner, the people above them and its creator) change its ID code' using errcode = '42501';
  end if;
  update public.group_projects set id_code = upper(btrim(coalesce(p_code, ''))) where id = p_id;
end $$;


--
-- Name: set_project_scope(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_project_scope(p_id uuid, p_scope text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v public.group_projects%rowtype;
begin
  select * into v from public.group_projects where id = p_id for update;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if coalesce(p_scope, '') not in ('me', 'below', 'all') then
    raise exception 'scope is me, below or all' using errcode = '22023';
  end if;
  if not public.can_manage_project(v.scope, v.scope_owner, v.created_by) then
    raise exception 'only the project''s owner, the people above them and admins change who uses it' using errcode = '42501';
  end if;
  if p_scope = 'all' and coalesce(public.current_app_role()::text, '') not in ('admin', 'l3') then
    raise exception 'only admins and L3s open a project to everyone; ask the person above you' using errcode = '42501';
  end if;
  update public.group_projects
     set scope = p_scope, scope_owner = case when p_scope = 'all' then null else auth.uid() end
   where id = p_id;
  if p_scope = 'all' then
    update public.project_share_requests
       set status = 'approved', result_scope = 'all', decided_by = auth.uid(), decided_at = now()
     where group_project_id = p_id and status = 'pending';
  end if;
end $$;


--
-- Name: set_teams_webhook(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_teams_webhook(p_url text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
begin
  if not public.is_admin() then
    raise exception 'only admins set the Teams address' using errcode = '42501';
  end if;
  if p_url is null or btrim(p_url) = '' then
    delete from private.teams_settings;
  else
    insert into private.teams_settings (id, webhook_url, updated_by, updated_at) values (1, btrim(p_url), auth.uid(), now())
    on conflict (id) do update set webhook_url = excluded.webhook_url, updated_by = excluded.updated_by, updated_at = now();
  end if;
end $$;


--
-- Name: share_quick_link(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.share_quick_link(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  t text := public.my_team();
begin
  if t = '' then
    raise exception '조직도에 팀이 있어야 팀 링크로 바꿀 수 있습니다';
  end if;
  perform set_config('quick_links.sharing', 'on', true);
  update public.quick_links set team = t where id = p_id and user_id = auth.uid() and team is null;
  if not found then
    perform set_config('quick_links.sharing', 'off', true);
    raise exception '내가 만든 내 링크만 팀 링크로 바꿀 수 있습니다';
  end if;
  perform set_config('quick_links.sharing', 'off', true);
  insert into public.quick_link_notes (link_id, user_id, body) values (p_id, auth.uid(), '팀 링크로 전환');
end $$;


--
-- Name: task_moments_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.task_moments_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  new.card_id := old.card_id;
  new.author_id := old.author_id;
  new.created_at := old.created_at;
  new.seq := old.seq;
  new.content := old.content;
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


--
-- Name: task_moments_seq(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.task_moments_seq() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  p uuid;
begin
  select group_project_id into p from public.kanban_cards where id = new.card_id;
  perform pg_advisory_xact_lock(hashtext('task_moments_seq:' || coalesce(p::text, '-')));
  select coalesce(max(m.seq), 0) + 1 into new.seq
    from public.task_moments m join public.kanban_cards c on c.id = m.card_id
   where c.group_project_id is not distinct from p;
  return new;
end $$;


--
-- Name: team_of(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.team_of(p_user uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select nullif(btrim(team), '') from public.profiles where id = p_user
$$;


--
-- Name: teams_webhook_hint(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.teams_webhook_hint() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
  select case when public.is_admin() then (select '…' || right(webhook_url, 6) from private.teams_settings where id = 1) end
$$;


--
-- Name: touch_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.updated_at := now();
  return new;
end $$;


--
-- Name: undo_kanban_merge(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.undo_kanban_merge(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  update public.kanban_merges set undone_at = now()
  where id = p_id and user_id = auth.uid() and undone_at is null;
  if not found then
    raise exception 'only your own merges are undone' using errcode = '42501';
  end if;
end $$;


--
-- Name: unique_id_code(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.unique_id_code(p_base text, p_except uuid DEFAULT NULL::uuid) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare
  base text := case when char_length(p_base) < 2 then rpad(p_base, 2, 'X') else left(p_base, 6) end;
  candidate text := base;
  n integer := 2;
begin
  while candidate = 'ETC' or exists (select 1 from public.group_projects where id_code = candidate and id is distinct from p_except) loop
    candidate := left(base, 4) || n;
    n := n + 1;
  end loop;
  return candidate;
end $$;


--
-- Name: update_board_post(uuid, text, jsonb, text, text[], text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_board_post(p_id uuid, p_title text, p_body jsonb, p_body_text text, p_tags text[], p_note text DEFAULT ''::text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  perform set_config('board.edit_note', coalesce(p_note, ''), true);
  update public.board_posts set title = btrim(p_title), body = p_body, body_text = p_body_text, tags = p_tags where id = p_id;
  if not found then
    raise exception '내 글(관리자는 모든 글, 온보딩안내서는 누구나)만 고칠 수 있습니다' using errcode = '42501';
  end if;
  perform set_config('board.edit_note', '', true);
end $$;


--
-- Name: visible_user_ids(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.visible_user_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with recursive
    me as (select id, role from public.profiles where id = auth.uid()),
    below (id) as (
      select p.id from public.profiles p where p.manager_id = auth.uid()
      union
      select p.id from public.profiles p join below b on p.manager_id = b.id
    ),
    rank_of (role, n) as (values ('l1'::public.app_role, 1), ('l2', 2), ('l3', 3), ('admin', 4))
  select id from me
  union
  select p.id from public.profiles p, me where me.role = 'admin'
  union
  select p.id from below b
    join public.profiles p on p.id = b.id
    join rank_of rp on rp.role = p.role
    cross join me join rank_of rm on rm.role = me.role
   where rm.n > rp.n
  union
  select r.owner_id from public.access_requests r
   where r.requester_id = auth.uid() and r.status = 'approved' and r.expires_at > now()
$$;


--
-- Name: wiki_pages_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.wiki_pages_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if tg_op = 'UPDATE' then
    new.group_project_id := old.group_project_id;
    new.author_id := old.author_id;
    new.created_at := old.created_at;
    -- only the parent's deletion (on delete set null) takes a sub-page out from under it
    if new.parent_id is not null then
      new.parent_id := old.parent_id;
    end if;
    if new.title is distinct from old.title or new.body is distinct from old.body then
      new.updated_at := now();
    else
      new.updated_at := old.updated_at;
    end if;
    return new;
  end if;
  if new.parent_id is not null and not exists (
    select 1 from public.wiki_pages p where p.id = new.parent_id and p.parent_id is null and p.group_project_id = new.group_project_id
  ) then
    raise exception 'a sub-page goes under a top page of the same project' using errcode = '22023';
  end if;
  return new;
end $$;


--
-- Name: wiki_pages_news(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.wiki_pages_news() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if tg_op = 'DELETE' then
    delete from public.team_news where ref_id = old.id and kind = 'wiki';
    return old;
  end if;
  insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id)
  values ('wiki', 'wiki', null, new.author_id, new.title, coalesce((select name from public.group_projects where id = new.group_project_id), ''), new.id);
  return new;
end $$;


--
-- Name: work_requests_news(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.work_requests_news() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  t text;
  who text;
begin
  if tg_op = 'INSERT' then
    t := public.team_of(new.from_id);
    who := (select name from public.profiles where id = new.to_id);
    if t is not null then
      insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id) values ('work', 'request', t, new.from_id, new.task, coalesce('→ ' || who, ''), new.id);
    end if;
  elsif old.status = 'open' and new.status in ('accepted', 'scheduled') then
    t := public.team_of(new.to_id);
    who := (select name from public.profiles where id = new.from_id);
    if t is not null then
      insert into public.team_news (tab, kind, team, actor_id, title, detail, ref_id)
      values ('work', 'answer', t, new.to_id, new.task, case when new.status = 'accepted' then '수락' else '일정 잡음' end || coalesce(' · ' || who || '의 요청', ''), new.id);
    end if;
  end if;
  return new;
end $$;


--
-- Name: ai_settings; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.ai_settings (
    id smallint DEFAULT 1 NOT NULL,
    api_key text NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_settings_api_key_check CHECK ((length(btrim(api_key)) >= 20)),
    CONSTRAINT ai_settings_id_check CHECK ((id = 1))
);


--
-- Name: push_settings; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.push_settings (
    key text NOT NULL,
    value text NOT NULL
);


--
-- Name: teams_settings; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.teams_settings (
    id smallint DEFAULT 1 NOT NULL,
    webhook_url text NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT teams_settings_id_check CHECK ((id = 1)),
    CONSTRAINT teams_settings_webhook_url_check CHECK (((webhook_url ~* '^https://'::text) AND (char_length(webhook_url) <= 2000)))
);


--
-- Name: access_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.access_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    requester_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    decided_at timestamp with time zone,
    expires_at timestamp with time zone,
    CONSTRAINT access_requests_check CHECK ((requester_id <> owner_id)),
    CONSTRAINT access_requests_check1 CHECK (((status = 'approved'::text) = (expires_at IS NOT NULL))),
    CONSTRAINT access_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'denied'::text])))
);


--
-- Name: ai_usage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_usage (
    id bigint NOT NULL,
    user_id uuid NOT NULL,
    owner_id uuid,
    work_date date NOT NULL,
    model text NOT NULL,
    input_tokens integer DEFAULT 0 NOT NULL,
    output_tokens integer DEFAULT 0 NOT NULL,
    cost_usd numeric(10,6) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ai_usage_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ai_usage ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ai_usage_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: board_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.board_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    post_id uuid NOT NULL,
    author_id uuid DEFAULT auth.uid() NOT NULL,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT board_comments_body_check CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 2000)))
);


--
-- Name: board_post_edits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.board_post_edits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    post_id uuid NOT NULL,
    editor_id uuid,
    edited_at timestamp with time zone DEFAULT now() NOT NULL,
    changed text[] DEFAULT '{}'::text[] NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    CONSTRAINT board_post_edits_note_check CHECK ((char_length(note) <= 500))
);


--
-- Name: board_posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.board_posts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    author_id uuid DEFAULT auth.uid() NOT NULL,
    title text NOT NULL,
    body jsonb DEFAULT '{}'::jsonb NOT NULL,
    body_text text DEFAULT ''::text NOT NULL,
    tags text[] DEFAULT ARRAY['일반'::text] NOT NULL,
    pinned boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    renotified_at timestamp with time zone,
    CONSTRAINT board_posts_body_text_check CHECK ((char_length(body_text) <= 20000)),
    CONSTRAINT board_posts_tags_check CHECK ((((cardinality(tags) >= 1) AND (cardinality(tags) <= 3)) AND (tags <@ ARRAY['공지사항'::text, '온보딩안내서'::text, '업데이트 히스토리'::text, '일반'::text]))),
    CONSTRAINT board_posts_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 200)))
);


--
-- Name: board_reads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.board_reads (
    user_id uuid DEFAULT auth.uid() NOT NULL,
    post_id uuid NOT NULL,
    read_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: correction_proposals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.correction_proposals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    author_id uuid NOT NULL,
    work_date date NOT NULL,
    items jsonb NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    by_ai boolean DEFAULT false NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    applied integer[],
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    answered_at timestamp with time zone,
    answer_note text DEFAULT ''::text NOT NULL,
    resent_from uuid,
    author_read_at timestamp with time zone,
    CONSTRAINT correction_proposals_answer_note_check CHECK ((length(answer_note) <= 1000)),
    CONSTRAINT correction_proposals_check CHECK ((owner_id <> author_id)),
    CONSTRAINT correction_proposals_items_check CHECK (((jsonb_typeof(items) = 'array'::text) AND ((jsonb_array_length(items) >= 1) AND (jsonb_array_length(items) <= 48)))),
    CONSTRAINT correction_proposals_note_check CHECK ((length(note) <= 1000)),
    CONSTRAINT correction_proposals_status_check CHECK ((status = ANY (ARRAY['open'::text, 'answered'::text])))
);


--
-- Name: galaxy_ai_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.galaxy_ai_runs (
    id bigint NOT NULL,
    kind text NOT NULL,
    group_project_id uuid,
    model text,
    moments integer DEFAULT 0 NOT NULL,
    input_tokens integer DEFAULT 0 NOT NULL,
    output_tokens integer DEFAULT 0 NOT NULL,
    cost_usd numeric(10,6) DEFAULT 0 NOT NULL,
    summary jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT galaxy_ai_runs_kind_check CHECK ((kind = ANY (ARRAY['tags'::text, 'night'::text]))),
    CONSTRAINT galaxy_ai_runs_summary_check CHECK ((jsonb_typeof(summary) = 'object'::text))
);


--
-- Name: galaxy_ai_runs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.galaxy_ai_runs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.galaxy_ai_runs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: galaxy_suggestions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.galaxy_suggestions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_project_id uuid NOT NULL,
    card_a uuid NOT NULL,
    card_b uuid NOT NULL,
    reason text NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    sources jsonb DEFAULT '[]'::jsonb NOT NULL,
    status text DEFAULT 'suggested'::text NOT NULL,
    decided_by uuid,
    decided_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT galaxy_suggestions_check CHECK ((card_a < card_b)),
    CONSTRAINT galaxy_suggestions_reason_check CHECK (((char_length(btrim(reason)) >= 1) AND (char_length(btrim(reason)) <= 300))),
    CONSTRAINT galaxy_suggestions_sources_check CHECK ((jsonb_typeof(sources) = 'array'::text)),
    CONSTRAINT galaxy_suggestions_status_check CHECK ((status = ANY (ARRAY['suggested'::text, 'confirmed'::text, 'dismissed'::text]))),
    CONSTRAINT galaxy_suggestions_tags_check CHECK (((cardinality(tags) <= 6) AND public.moment_tags_ok(tags)))
);


--
-- Name: galaxy_wikis; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.galaxy_wikis (
    group_project_id uuid NOT NULL,
    store_id text NOT NULL,
    files jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT galaxy_wikis_files_check CHECK ((jsonb_typeof(files) = 'object'::text))
);


--
-- Name: group_projects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.group_projects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text,
    name text NOT NULL,
    name_key text GENERATED ALWAYS AS (public.project_name_key(name)) STORED,
    kind public.project_kind NOT NULL,
    system_key text,
    counts_toward_total boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    status public.project_status DEFAULT 'active'::public.project_status NOT NULL,
    first_seen_import_id uuid,
    last_seen_import_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    hidden boolean DEFAULT false NOT NULL,
    manual boolean DEFAULT false NOT NULL,
    sheet_name text,
    sheet_name_key text GENERATED ALWAYS AS (public.project_name_key(sheet_name)) STORED,
    owner_id uuid,
    id_code text,
    scope text DEFAULT 'all'::text NOT NULL,
    scope_owner uuid,
    created_by uuid DEFAULT auth.uid(),
    CONSTRAINT group_projects_id_code_format CHECK (((id_code ~ '^[A-Z0-9]{2,6}$'::text) AND (id_code <> 'ETC'::text))),
    CONSTRAINT group_projects_scope_check CHECK ((scope = ANY (ARRAY['me'::text, 'below'::text, 'all'::text])))
);


--
-- Name: invitations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    role public.app_role DEFAULT 'l1'::public.app_role NOT NULL,
    can_export boolean DEFAULT true NOT NULL,
    invited_by uuid,
    status public.invite_status DEFAULT 'pending'::public.invite_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    accepted_at timestamp with time zone,
    CONSTRAINT invitations_email_check CHECK ((email = lower(email)))
);


--
-- Name: kanban_cards_task_no_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.kanban_cards ALTER COLUMN task_no ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.kanban_cards_task_no_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: kanban_merges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kanban_merges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    group_project_id uuid,
    label text DEFAULT ''::text NOT NULL,
    from_type uuid,
    to_type uuid,
    merged_at timestamp with time zone DEFAULT now() NOT NULL,
    undone_at timestamp with time zone,
    CONSTRAINT kanban_merges_check CHECK ((from_type IS DISTINCT FROM to_type))
);


--
-- Name: kanban_moves; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kanban_moves (
    id bigint NOT NULL,
    card_id uuid NOT NULL,
    user_id uuid NOT NULL,
    from_status public.kanban_status,
    to_status public.kanban_status NOT NULL,
    reason text DEFAULT 'manual'::text NOT NULL,
    moved_at timestamp with time zone DEFAULT now() NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    CONSTRAINT kanban_moves_note_length CHECK ((char_length(note) <= 500)),
    CONSTRAINT kanban_moves_reason_check CHECK ((reason = ANY (ARRAY['manual'::text, 'log'::text])))
);


--
-- Name: kanban_moves_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.kanban_moves ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.kanban_moves_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: leave_balances; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.leave_balances (
    user_id uuid NOT NULL,
    base_date date,
    base_days numeric(6,2),
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    hire_date date,
    CONSTRAINT leave_balances_base_days_check CHECK (((base_days >= ('-99'::integer)::numeric) AND (base_days <= (999)::numeric))),
    CONSTRAINT leave_balances_base_pair CHECK (((base_date IS NULL) = (base_days IS NULL))),
    CONSTRAINT leave_balances_has_value CHECK (((base_date IS NOT NULL) OR (hire_date IS NOT NULL)))
);


--
-- Name: leave_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.leave_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    leave_type public.leave_type NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    hours_per_day numeric(4,1) NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    CONSTRAINT leave_requests_check CHECK ((end_date >= start_date)),
    CONSTRAINT leave_requests_hours_per_day_check CHECK (((hours_per_day > (0)::numeric) AND (hours_per_day <= (24)::numeric)))
);


--
-- Name: master_imports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_imports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    file_name text NOT NULL,
    source text NOT NULL,
    content_hash text NOT NULL,
    uploaded_by uuid,
    is_baseline boolean DEFAULT false NOT NULL,
    total_count integer DEFAULT 0 NOT NULL,
    added_count integer DEFAULT 0 NOT NULL,
    missing_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT master_imports_source_check CHECK ((source = ANY (ARRAY['manual'::text, 'ingest'::text])))
);


--
-- Name: nonwork_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nonwork_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT nonwork_items_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 40)))
);


--
-- Name: org_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.org_settings (
    id integer DEFAULT 1 NOT NULL,
    ai_enabled boolean DEFAULT false NOT NULL,
    ai_model text DEFAULT 'claude-haiku-5-5'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    ai_daily_limit integer DEFAULT 10 NOT NULL,
    chip_chars integer DEFAULT 8 NOT NULL,
    galaxy_ai_enabled boolean DEFAULT false NOT NULL,
    galaxy_ai_monthly_usd numeric(6,2) DEFAULT 10 NOT NULL,
    CONSTRAINT org_settings_ai_daily_limit_check CHECK (((ai_daily_limit >= 0) AND (ai_daily_limit <= 200))),
    CONSTRAINT org_settings_chip_chars_check CHECK (((chip_chars >= 5) AND (chip_chars <= 12))),
    CONSTRAINT org_settings_galaxy_ai_monthly_usd_check CHECK (((galaxy_ai_monthly_usd >= (0)::numeric) AND (galaxy_ai_monthly_usd <= (100)::numeric))),
    CONSTRAINT org_settings_id_check CHECK ((id = 1))
);


--
-- Name: plan_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plan_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    kind text DEFAULT 'bar'::text NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    important boolean DEFAULT false NOT NULL,
    assignees uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    group_project_id uuid,
    note text DEFAULT ''::text NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT plan_events_assignees_check CHECK ((cardinality(assignees) <= 100)),
    CONSTRAINT plan_events_check CHECK ((end_date >= start_date)),
    CONSTRAINT plan_events_check1 CHECK (((kind = 'bar'::text) OR (end_date = start_date))),
    CONSTRAINT plan_events_check2 CHECK (((end_date - start_date) <= 3660)),
    CONSTRAINT plan_events_kind_check CHECK ((kind = ANY (ARRAY['bar'::text, 'milestone'::text]))),
    CONSTRAINT plan_events_note_check CHECK ((char_length(note) <= 2000)),
    CONSTRAINT plan_events_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 200)))
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    email text NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    engineer_code text DEFAULT ''::text NOT NULL,
    role public.app_role DEFAULT 'l1'::public.app_role NOT NULL,
    can_export boolean DEFAULT true NOT NULL,
    timezone text DEFAULT 'Asia/Seoul'::text NOT NULL,
    work_start text DEFAULT '07:30'::text NOT NULL,
    work_end text DEFAULT '16:30'::text NOT NULL,
    lunch_start text DEFAULT '12:00'::text NOT NULL,
    lunch_end text DEFAULT '13:00'::text NOT NULL,
    daily_target_hours numeric(4,1) DEFAULT 8.0 NOT NULL,
    template_style text DEFAULT 'detailed'::text NOT NULL,
    preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    manager_id uuid,
    team text DEFAULT ''::text NOT NULL,
    job_title text DEFAULT ''::text NOT NULL,
    CONSTRAINT profiles_daily_target_hours_check CHECK (((daily_target_hours >= (0)::numeric) AND (daily_target_hours <= (24)::numeric))),
    CONSTRAINT profiles_job_title_length CHECK ((char_length(job_title) <= 60)),
    CONSTRAINT profiles_lunch_end_check CHECK ((lunch_end ~ '^\d{2}:\d{2}$'::text)),
    CONSTRAINT profiles_lunch_start_check CHECK ((lunch_start ~ '^\d{2}:\d{2}$'::text)),
    CONSTRAINT profiles_template_style_check CHECK ((template_style = ANY (ARRAY['compact'::text, 'detailed'::text, 'project_first'::text]))),
    CONSTRAINT profiles_work_end_check CHECK ((work_end ~ '^\d{2}:\d{2}$'::text)),
    CONSTRAINT profiles_work_start_check CHECK ((work_start ~ '^\d{2}:\d{2}$'::text))
);


--
-- Name: project_aliases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_aliases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_project_id uuid NOT NULL,
    alias text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid,
    CONSTRAINT project_aliases_alias_check CHECK ((btrim(alias) <> ''::text))
);


--
-- Name: project_deletions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_deletions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_project_id uuid,
    name text NOT NULL,
    id_code text,
    kind public.project_kind,
    scope text DEFAULT 'all'::text NOT NULL,
    scope_owner uuid,
    created_by uuid,
    deleted_by uuid,
    deleted_at timestamp with time zone DEFAULT now() NOT NULL,
    restored_by uuid,
    restored_at timestamp with time zone
);


--
-- Name: project_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    url text NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT project_links_title_check CHECK ((char_length(title) <= 200)),
    CONSTRAINT project_links_url_check CHECK (((url ~* '^https?://'::text) AND (char_length(url) <= 2000)))
);


--
-- Name: project_share_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_share_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_project_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    approver_id uuid,
    status text DEFAULT 'pending'::text NOT NULL,
    result_scope text,
    decided_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    decided_at timestamp with time zone,
    CONSTRAINT project_share_requests_result_scope_check CHECK ((result_scope = ANY (ARRAY['below'::text, 'all'::text]))),
    CONSTRAINT project_share_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'denied'::text])))
);


--
-- Name: push_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid DEFAULT auth.uid() NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    user_agent text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_sent_at timestamp with time zone,
    last_error text,
    CONSTRAINT push_subscriptions_auth_check CHECK (((char_length(auth) >= 1) AND (char_length(auth) <= 100))),
    CONSTRAINT push_subscriptions_endpoint_check CHECK (((endpoint ~ '^https://'::text) AND (char_length(endpoint) <= 2000))),
    CONSTRAINT push_subscriptions_p256dh_check CHECK (((char_length(p256dh) >= 1) AND (char_length(p256dh) <= 200))),
    CONSTRAINT push_subscriptions_user_agent_check CHECK ((char_length(user_agent) <= 200))
);


--
-- Name: quick_link_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quick_link_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    link_id uuid NOT NULL,
    user_id uuid DEFAULT auth.uid(),
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT quick_link_notes_body_check CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 500)))
);


--
-- Name: quick_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quick_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid DEFAULT auth.uid() NOT NULL,
    team text,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    url text NOT NULL,
    source_link_id uuid,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT quick_links_description_check CHECK ((char_length(description) <= 200)),
    CONSTRAINT quick_links_team_check CHECK (((team IS NULL) OR (btrim(team) <> ''::text))),
    CONSTRAINT quick_links_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 80))),
    CONSTRAINT quick_links_url_check CHECK (((url ~* '^https?://[^\s]+$'::text) AND (char_length(url) <= 2000)))
);


--
-- Name: task_moments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_moments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    card_id uuid NOT NULL,
    author_id uuid DEFAULT auth.uid() NOT NULL,
    title text NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    images text[] DEFAULT '{}'::text[] NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    ai_tags text[] DEFAULT '{}'::text[] NOT NULL,
    ai_tagged_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    edited_at timestamp with time zone,
    seq integer NOT NULL,
    content text,
    CONSTRAINT task_moments_ai_tags_check CHECK (((cardinality(ai_tags) <= 6) AND public.moment_tags_ok(ai_tags))),
    CONSTRAINT task_moments_body_check CHECK ((char_length(body) <= 2000)),
    CONSTRAINT task_moments_content_check CHECK (((content IS NULL) OR (char_length(content) <= 2000))),
    CONSTRAINT task_moments_images_check CHECK ((cardinality(images) <= 4)),
    CONSTRAINT task_moments_tags_check CHECK (((cardinality(tags) <= 8) AND public.moment_tags_ok(tags))),
    CONSTRAINT task_moments_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 80)))
);


--
-- Name: task_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    kind public.slot_kind DEFAULT 'work'::public.slot_kind NOT NULL,
    group_project_id uuid,
    label text DEFAULT ''::text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    color text,
    work_type_id uuid,
    CONSTRAINT task_templates_check CHECK (((btrim(label) <> ''::text) OR (btrim(description) <> ''::text))),
    CONSTRAINT task_templates_color_check CHECK ((color ~ '^#[0-9A-Fa-f]{6}$'::text))
);


--
-- Name: team_news; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.team_news (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tab text NOT NULL,
    kind text NOT NULL,
    team text,
    actor_id uuid,
    title text DEFAULT ''::text NOT NULL,
    detail text DEFAULT ''::text NOT NULL,
    ref_id uuid,
    card_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT team_news_kind_check CHECK ((kind = ANY (ARRAY['notice'::text, 'link'::text, 'shared'::text, 'done'::text, 'donecheck'::text, 'start'::text, 'request'::text, 'answer'::text, 'leave'::text, 'wiki'::text]))),
    CONSTRAINT team_news_tab_check CHECK ((tab = ANY (ARRAY['team'::text, 'work'::text, 'wiki'::text]))),
    CONSTRAINT team_news_team_check CHECK (((team IS NULL) OR (btrim(team) <> ''::text)))
);


--
-- Name: team_news_reads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.team_news_reads (
    user_id uuid DEFAULT auth.uid() NOT NULL,
    news_id uuid NOT NULL,
    read_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: time_slots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.time_slots (
    user_id uuid NOT NULL,
    work_date date NOT NULL,
    slot_index smallint NOT NULL,
    kind public.slot_kind DEFAULT 'work'::public.slot_kind NOT NULL,
    group_project_id uuid,
    label text DEFAULT ''::text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    focus smallint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    details text DEFAULT ''::text NOT NULL,
    work_type_id uuid,
    CONSTRAINT time_slots_details_check CHECK ((length(details) <= 2000)),
    CONSTRAINT time_slots_focus_check CHECK (((focus >= 0) AND (focus <= 3))),
    CONSTRAINT time_slots_slot_index_check CHECK (((slot_index >= 0) AND (slot_index <= 47)))
);


--
-- Name: user_backgrounds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_backgrounds (
    user_id uuid NOT NULL,
    image_data text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_backgrounds_image_data_check CHECK (((image_data ~~ 'data:image/%'::text) AND (length(image_data) <= 3000000)))
);


--
-- Name: wiki_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wiki_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    page_id uuid NOT NULL,
    author_id uuid DEFAULT auth.uid() NOT NULL,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wiki_comments_body_check CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 2000)))
);


--
-- Name: wiki_pages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wiki_pages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_project_id uuid NOT NULL,
    parent_id uuid,
    author_id uuid DEFAULT auth.uid() NOT NULL,
    title text NOT NULL,
    body jsonb DEFAULT '{}'::jsonb NOT NULL,
    body_text text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wiki_pages_body_text_check CHECK ((char_length(body_text) <= 20000)),
    CONSTRAINT wiki_pages_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 200)))
);


--
-- Name: work_days; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.work_days (
    user_id uuid NOT NULL,
    work_date date NOT NULL,
    start_time text NOT NULL,
    end_time text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT work_days_check CHECK (((end_time > start_time) AND (end_time <= '24:00'::text))),
    CONSTRAINT work_days_end_time_check CHECK ((end_time ~ '^\d{2}:\d{2}$'::text)),
    CONSTRAINT work_days_start_time_check CHECK ((start_time ~ '^\d{2}:\d{2}$'::text))
);


--
-- Name: work_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.work_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    from_id uuid DEFAULT auth.uid() NOT NULL,
    to_id uuid NOT NULL,
    group_project_id uuid,
    label text DEFAULT ''::text NOT NULL,
    work_type_id uuid,
    task text NOT NULL,
    reason text DEFAULT ''::text NOT NULL,
    priority text DEFAULT 'urgent'::text NOT NULL,
    due_date date,
    budget_hours numeric(5,1),
    status text DEFAULT 'open'::text NOT NULL,
    answer text DEFAULT ''::text NOT NULL,
    answered_at timestamp with time zone,
    card_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT work_requests_answer_check CHECK ((char_length(answer) <= 1000)),
    CONSTRAINT work_requests_budget_hours_check CHECK (((budget_hours IS NULL) OR ((budget_hours > (0)::numeric) AND (budget_hours <= (999)::numeric)))),
    CONSTRAINT work_requests_check CHECK ((from_id <> to_id)),
    CONSTRAINT work_requests_label_check CHECK ((char_length(label) <= 200)),
    CONSTRAINT work_requests_priority_check CHECK ((priority = ANY (ARRAY['urgent'::text, 'high'::text, 'normal'::text]))),
    CONSTRAINT work_requests_reason_check CHECK ((char_length(reason) <= 1000)),
    CONSTRAINT work_requests_status_check CHECK ((status = ANY (ARRAY['open'::text, 'accepted'::text, 'scheduled'::text, 'deferred'::text, 'done'::text, 'cancelled'::text]))),
    CONSTRAINT work_requests_task_check CHECK (((char_length(btrim(task)) >= 1) AND (char_length(btrim(task)) <= 300)))
);


--
-- Name: work_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.work_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    name_key text GENERATED ALWAYS AS (public.project_name_key(name)) STORED,
    sort_order integer DEFAULT 0 NOT NULL,
    color text,
    hidden boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT work_types_color_check CHECK ((color ~ '^#[0-9A-Fa-f]{6}$'::text)),
    CONSTRAINT work_types_name_check CHECK ((btrim(name) <> ''::text))
);


--
-- Name: ai_settings ai_settings_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.ai_settings
    ADD CONSTRAINT ai_settings_pkey PRIMARY KEY (id);


--
-- Name: push_settings push_settings_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.push_settings
    ADD CONSTRAINT push_settings_pkey PRIMARY KEY (key);


--
-- Name: teams_settings teams_settings_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.teams_settings
    ADD CONSTRAINT teams_settings_pkey PRIMARY KEY (id);


--
-- Name: access_requests access_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_requests
    ADD CONSTRAINT access_requests_pkey PRIMARY KEY (id);


--
-- Name: ai_usage ai_usage_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_usage
    ADD CONSTRAINT ai_usage_pkey PRIMARY KEY (id);


--
-- Name: board_comments board_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_comments
    ADD CONSTRAINT board_comments_pkey PRIMARY KEY (id);


--
-- Name: board_post_edits board_post_edits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_post_edits
    ADD CONSTRAINT board_post_edits_pkey PRIMARY KEY (id);


--
-- Name: board_posts board_posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_posts
    ADD CONSTRAINT board_posts_pkey PRIMARY KEY (id);


--
-- Name: board_reads board_reads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_reads
    ADD CONSTRAINT board_reads_pkey PRIMARY KEY (user_id, post_id);


--
-- Name: correction_proposals correction_proposals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.correction_proposals
    ADD CONSTRAINT correction_proposals_pkey PRIMARY KEY (id);


--
-- Name: galaxy_ai_runs galaxy_ai_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.galaxy_ai_runs
    ADD CONSTRAINT galaxy_ai_runs_pkey PRIMARY KEY (id);


--
-- Name: galaxy_suggestions galaxy_suggestions_group_project_id_card_a_card_b_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.galaxy_suggestions
    ADD CONSTRAINT galaxy_suggestions_group_project_id_card_a_card_b_key UNIQUE (group_project_id, card_a, card_b);


--
-- Name: galaxy_suggestions galaxy_suggestions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.galaxy_suggestions
    ADD CONSTRAINT galaxy_suggestions_pkey PRIMARY KEY (id);


--
-- Name: galaxy_wikis galaxy_wikis_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.galaxy_wikis
    ADD CONSTRAINT galaxy_wikis_pkey PRIMARY KEY (group_project_id);


--
-- Name: group_projects group_projects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.group_projects
    ADD CONSTRAINT group_projects_pkey PRIMARY KEY (id);


--
-- Name: group_projects group_projects_system_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.group_projects
    ADD CONSTRAINT group_projects_system_key_key UNIQUE (system_key);


--
-- Name: invitations invitations_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT invitations_email_key UNIQUE (email);


--
-- Name: invitations invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT invitations_pkey PRIMARY KEY (id);


--
-- Name: kanban_cards kanban_cards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_cards
    ADD CONSTRAINT kanban_cards_pkey PRIMARY KEY (id);


--
-- Name: kanban_merges kanban_merges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_merges
    ADD CONSTRAINT kanban_merges_pkey PRIMARY KEY (id);


--
-- Name: kanban_moves kanban_moves_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_moves
    ADD CONSTRAINT kanban_moves_pkey PRIMARY KEY (id);


--
-- Name: leave_balances leave_balances_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_balances
    ADD CONSTRAINT leave_balances_pkey PRIMARY KEY (user_id);


--
-- Name: leave_requests leave_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_requests
    ADD CONSTRAINT leave_requests_pkey PRIMARY KEY (id);


--
-- Name: master_imports master_imports_content_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_imports
    ADD CONSTRAINT master_imports_content_hash_key UNIQUE (content_hash);


--
-- Name: master_imports master_imports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_imports
    ADD CONSTRAINT master_imports_pkey PRIMARY KEY (id);


--
-- Name: nonwork_items nonwork_items_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nonwork_items
    ADD CONSTRAINT nonwork_items_name_key UNIQUE (name);


--
-- Name: nonwork_items nonwork_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nonwork_items
    ADD CONSTRAINT nonwork_items_pkey PRIMARY KEY (id);


--
-- Name: org_settings org_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.org_settings
    ADD CONSTRAINT org_settings_pkey PRIMARY KEY (id);


--
-- Name: plan_events plan_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_events
    ADD CONSTRAINT plan_events_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_email_key UNIQUE (email);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: project_aliases project_aliases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_aliases
    ADD CONSTRAINT project_aliases_pkey PRIMARY KEY (id);


--
-- Name: project_deletions project_deletions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_deletions
    ADD CONSTRAINT project_deletions_pkey PRIMARY KEY (id);


--
-- Name: project_links project_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_links
    ADD CONSTRAINT project_links_pkey PRIMARY KEY (id);


--
-- Name: project_share_requests project_share_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_share_requests
    ADD CONSTRAINT project_share_requests_pkey PRIMARY KEY (id);


--
-- Name: push_subscriptions push_subscriptions_endpoint_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_endpoint_key UNIQUE (endpoint);


--
-- Name: push_subscriptions push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: quick_link_notes quick_link_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quick_link_notes
    ADD CONSTRAINT quick_link_notes_pkey PRIMARY KEY (id);


--
-- Name: quick_links quick_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quick_links
    ADD CONSTRAINT quick_links_pkey PRIMARY KEY (id);


--
-- Name: task_moments task_moments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_moments
    ADD CONSTRAINT task_moments_pkey PRIMARY KEY (id);


--
-- Name: task_templates task_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_templates
    ADD CONSTRAINT task_templates_pkey PRIMARY KEY (id);


--
-- Name: team_news team_news_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_news
    ADD CONSTRAINT team_news_pkey PRIMARY KEY (id);


--
-- Name: team_news_reads team_news_reads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_news_reads
    ADD CONSTRAINT team_news_reads_pkey PRIMARY KEY (user_id, news_id);


--
-- Name: time_slots time_slots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_slots
    ADD CONSTRAINT time_slots_pkey PRIMARY KEY (user_id, work_date, slot_index);


--
-- Name: user_backgrounds user_backgrounds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_backgrounds
    ADD CONSTRAINT user_backgrounds_pkey PRIMARY KEY (user_id);


--
-- Name: wiki_comments wiki_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wiki_comments
    ADD CONSTRAINT wiki_comments_pkey PRIMARY KEY (id);


--
-- Name: wiki_pages wiki_pages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wiki_pages
    ADD CONSTRAINT wiki_pages_pkey PRIMARY KEY (id);


--
-- Name: work_days work_days_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_days
    ADD CONSTRAINT work_days_pkey PRIMARY KEY (user_id, work_date);


--
-- Name: work_requests work_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_requests
    ADD CONSTRAINT work_requests_pkey PRIMARY KEY (id);


--
-- Name: work_types work_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_types
    ADD CONSTRAINT work_types_pkey PRIMARY KEY (id);


--
-- Name: access_requests_one_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX access_requests_one_pending ON public.access_requests USING btree (requester_id, owner_id) WHERE (status = 'pending'::text);


--
-- Name: access_requests_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX access_requests_owner_idx ON public.access_requests USING btree (owner_id, status);


--
-- Name: ai_usage_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_usage_user_idx ON public.ai_usage USING btree (user_id, created_at);


--
-- Name: board_comments_post; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX board_comments_post ON public.board_comments USING btree (post_id, created_at);


--
-- Name: board_post_edits_post; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX board_post_edits_post ON public.board_post_edits USING btree (post_id, edited_at DESC);


--
-- Name: board_posts_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX board_posts_created ON public.board_posts USING btree (created_at DESC);


--
-- Name: correction_proposals_author_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX correction_proposals_author_idx ON public.correction_proposals USING btree (author_id, created_at);


--
-- Name: correction_proposals_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX correction_proposals_owner_idx ON public.correction_proposals USING btree (owner_id, status);


--
-- Name: correction_proposals_resent_from_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX correction_proposals_resent_from_idx ON public.correction_proposals USING btree (resent_from) WHERE (resent_from IS NOT NULL);


--
-- Name: galaxy_ai_runs_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX galaxy_ai_runs_created_idx ON public.galaxy_ai_runs USING btree (created_at);


--
-- Name: group_projects_id_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX group_projects_id_code_key ON public.group_projects USING btree (id_code);


--
-- Name: group_projects_name_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX group_projects_name_key_idx ON public.group_projects USING btree (name_key);


--
-- Name: group_projects_scope_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX group_projects_scope_owner_idx ON public.group_projects USING btree (scope_owner);


--
-- Name: group_projects_sheet_name_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX group_projects_sheet_name_key_idx ON public.group_projects USING btree (sheet_name_key);


--
-- Name: kanban_cards_board_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kanban_cards_board_idx ON public.kanban_cards USING btree (user_id, status, sort_order);


--
-- Name: kanban_cards_group_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kanban_cards_group_project_idx ON public.kanban_cards USING btree (group_project_id) WHERE (group_project_id IS NOT NULL);


--
-- Name: kanban_cards_project_no_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX kanban_cards_project_no_key ON public.kanban_cards USING btree (COALESCE(group_project_id, '00000000-0000-0000-0000-000000000000'::uuid), project_no);


--
-- Name: kanban_cards_task_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX kanban_cards_task_key ON public.kanban_cards USING btree (user_id, COALESCE((group_project_id)::text, ''::text), (
CASE
    WHEN (group_project_id IS NULL) THEN btrim(label)
    ELSE ''::text
END), COALESCE((work_type_id)::text, ''::text), btrim(description));


--
-- Name: kanban_cards_task_no_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX kanban_cards_task_no_key ON public.kanban_cards USING btree (task_no);


--
-- Name: kanban_merges_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX kanban_merges_active ON public.kanban_merges USING btree (user_id, COALESCE((group_project_id)::text, ''::text), label, COALESCE((from_type)::text, ''::text)) WHERE (undone_at IS NULL);


--
-- Name: kanban_moves_card_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kanban_moves_card_idx ON public.kanban_moves USING btree (card_id, moved_at);


--
-- Name: leave_requests_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leave_requests_user_idx ON public.leave_requests USING btree (user_id, start_date);


--
-- Name: plan_events_dates; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX plan_events_dates ON public.plan_events USING btree (end_date, start_date);


--
-- Name: profiles_manager_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX profiles_manager_idx ON public.profiles USING btree (manager_id);


--
-- Name: project_aliases_personal_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX project_aliases_personal_key ON public.project_aliases USING btree (user_id, public.project_name_key(alias)) WHERE (user_id IS NOT NULL);


--
-- Name: project_aliases_team_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX project_aliases_team_key ON public.project_aliases USING btree (public.project_name_key(alias)) WHERE (user_id IS NULL);


--
-- Name: project_deletions_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_deletions_project_idx ON public.project_deletions USING btree (group_project_id, deleted_at DESC);


--
-- Name: project_links_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_links_project_idx ON public.project_links USING btree (project_id, created_at);


--
-- Name: project_share_requests_approver_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_share_requests_approver_idx ON public.project_share_requests USING btree (approver_id, status);


--
-- Name: project_share_requests_one_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX project_share_requests_one_pending ON public.project_share_requests USING btree (group_project_id) WHERE (status = 'pending'::text);


--
-- Name: push_subscriptions_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX push_subscriptions_user_idx ON public.push_subscriptions USING btree (user_id);


--
-- Name: quick_link_notes_link_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quick_link_notes_link_idx ON public.quick_link_notes USING btree (link_id, created_at);


--
-- Name: quick_links_team_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quick_links_team_idx ON public.quick_links USING btree (team) WHERE (team IS NOT NULL);


--
-- Name: quick_links_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quick_links_user_idx ON public.quick_links USING btree (user_id);


--
-- Name: task_moments_card_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_moments_card_idx ON public.task_moments USING btree (card_id, created_at);


--
-- Name: task_moments_new_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_moments_new_idx ON public.task_moments USING btree (COALESCE(edited_at, created_at));


--
-- Name: task_templates_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_templates_user_idx ON public.task_templates USING btree (user_id, sort_order);


--
-- Name: team_news_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX team_news_created_idx ON public.team_news USING btree (created_at DESC);


--
-- Name: team_news_ref_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX team_news_ref_idx ON public.team_news USING btree (ref_id);


--
-- Name: team_news_team_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX team_news_team_idx ON public.team_news USING btree (team, created_at DESC);


--
-- Name: time_slots_group_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX time_slots_group_project_idx ON public.time_slots USING btree (group_project_id) WHERE (group_project_id IS NOT NULL);


--
-- Name: wiki_comments_page_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wiki_comments_page_idx ON public.wiki_comments USING btree (page_id, created_at);


--
-- Name: wiki_pages_parent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wiki_pages_parent_idx ON public.wiki_pages USING btree (parent_id);


--
-- Name: wiki_pages_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wiki_pages_project_idx ON public.wiki_pages USING btree (group_project_id, created_at);


--
-- Name: work_requests_from_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX work_requests_from_idx ON public.work_requests USING btree (from_id, created_at);


--
-- Name: work_requests_to_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX work_requests_to_idx ON public.work_requests USING btree (to_id, status);


--
-- Name: work_types_name_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX work_types_name_key ON public.work_types USING btree (name_key);


--
-- Name: board_posts board_posts_edit_log; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER board_posts_edit_log AFTER UPDATE ON public.board_posts FOR EACH ROW EXECUTE FUNCTION public.board_posts_edit_log();


--
-- Name: board_posts board_posts_keep; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER board_posts_keep BEFORE UPDATE ON public.board_posts FOR EACH ROW EXECUTE FUNCTION public.board_posts_keep();


--
-- Name: board_posts board_posts_news; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER board_posts_news AFTER INSERT OR DELETE ON public.board_posts FOR EACH ROW EXECUTE FUNCTION public.board_posts_news();


--
-- Name: group_projects group_projects_id_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER group_projects_id_code BEFORE INSERT ON public.group_projects FOR EACH ROW EXECUTE FUNCTION public.group_projects_id_code();


--
-- Name: group_projects group_projects_log_hidden; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER group_projects_log_hidden AFTER UPDATE OF hidden ON public.group_projects FOR EACH ROW EXECUTE FUNCTION public.group_projects_log_hidden();


--
-- Name: group_projects group_projects_remember_sheet_name; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER group_projects_remember_sheet_name BEFORE UPDATE OF name, sheet_name ON public.group_projects FOR EACH ROW EXECUTE FUNCTION public.remember_sheet_name();


--
-- Name: group_projects group_projects_scope_rules; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER group_projects_scope_rules BEFORE INSERT OR UPDATE ON public.group_projects FOR EACH ROW EXECUTE FUNCTION public.group_projects_scope_rules();


--
-- Name: kanban_cards kanban_cards_deleted_news; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER kanban_cards_deleted_news AFTER UPDATE OF deleted_at ON public.kanban_cards FOR EACH ROW EXECUTE FUNCTION public.kanban_cards_deleted_news();


--
-- Name: kanban_cards kanban_cards_news; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER kanban_cards_news AFTER UPDATE OF description, work_type_id, label, group_project_id ON public.kanban_cards FOR EACH ROW EXECUTE FUNCTION public.kanban_cards_news();


--
-- Name: kanban_cards kanban_cards_project_no; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER kanban_cards_project_no BEFORE INSERT ON public.kanban_cards FOR EACH ROW EXECUTE FUNCTION public.kanban_cards_project_no();


--
-- Name: kanban_moves kanban_moves_news; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER kanban_moves_news AFTER INSERT ON public.kanban_moves FOR EACH ROW EXECUTE FUNCTION public.kanban_moves_news();


--
-- Name: leave_requests leave_requests_keep; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER leave_requests_keep BEFORE UPDATE ON public.leave_requests FOR EACH ROW EXECUTE FUNCTION public.leave_requests_keep();


--
-- Name: leave_requests leave_requests_news; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER leave_requests_news AFTER INSERT OR DELETE OR UPDATE ON public.leave_requests FOR EACH ROW EXECUTE FUNCTION public.leave_requests_news();


--
-- Name: org_settings org_settings_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER org_settings_touch BEFORE UPDATE ON public.org_settings FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: plan_events plan_events_keep; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER plan_events_keep BEFORE UPDATE ON public.plan_events FOR EACH ROW EXECUTE FUNCTION public.plan_events_keep();


--
-- Name: profiles profiles_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_guard BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_profile_update();


--
-- Name: quick_links quick_links_keep; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER quick_links_keep BEFORE UPDATE ON public.quick_links FOR EACH ROW EXECUTE FUNCTION public.quick_links_keep();


--
-- Name: quick_links quick_links_news; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER quick_links_news AFTER INSERT OR DELETE OR UPDATE ON public.quick_links FOR EACH ROW EXECUTE FUNCTION public.quick_links_news();


--
-- Name: task_moments task_moments_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER task_moments_guard BEFORE UPDATE ON public.task_moments FOR EACH ROW EXECUTE FUNCTION public.task_moments_guard();


--
-- Name: task_moments task_moments_seq; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER task_moments_seq BEFORE INSERT ON public.task_moments FOR EACH ROW EXECUTE FUNCTION public.task_moments_seq();


--
-- Name: time_slots time_slots_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER time_slots_touch BEFORE UPDATE ON public.time_slots FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: user_backgrounds user_backgrounds_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER user_backgrounds_touch BEFORE UPDATE ON public.user_backgrounds FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: wiki_pages wiki_pages_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER wiki_pages_guard BEFORE INSERT OR UPDATE ON public.wiki_pages FOR EACH ROW EXECUTE FUNCTION public.wiki_pages_guard();


--
-- Name: wiki_pages wiki_pages_news; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER wiki_pages_news AFTER INSERT OR DELETE ON public.wiki_pages FOR EACH ROW EXECUTE FUNCTION public.wiki_pages_news();


--
-- Name: work_days work_days_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER work_days_touch BEFORE UPDATE ON public.work_days FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: work_requests work_requests_news; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER work_requests_news AFTER INSERT OR UPDATE OF status ON public.work_requests FOR EACH ROW EXECUTE FUNCTION public.work_requests_news();


--
-- Name: ai_settings ai_settings_updated_by_fkey; Type: FK CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.ai_settings
    ADD CONSTRAINT ai_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: teams_settings teams_settings_updated_by_fkey; Type: FK CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.teams_settings
    ADD CONSTRAINT teams_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: access_requests access_requests_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_requests
    ADD CONSTRAINT access_requests_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: access_requests access_requests_requester_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_requests
    ADD CONSTRAINT access_requests_requester_id_fkey FOREIGN KEY (requester_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: ai_usage ai_usage_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_usage
    ADD CONSTRAINT ai_usage_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: ai_usage ai_usage_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_usage
    ADD CONSTRAINT ai_usage_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: board_comments board_comments_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_comments
    ADD CONSTRAINT board_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: board_comments board_comments_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_comments
    ADD CONSTRAINT board_comments_post_id_fkey FOREIGN KEY (post_id) REFERENCES public.board_posts(id) ON DELETE CASCADE;


--
-- Name: board_post_edits board_post_edits_editor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_post_edits
    ADD CONSTRAINT board_post_edits_editor_id_fkey FOREIGN KEY (editor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: board_post_edits board_post_edits_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_post_edits
    ADD CONSTRAINT board_post_edits_post_id_fkey FOREIGN KEY (post_id) REFERENCES public.board_posts(id) ON DELETE CASCADE;


--
-- Name: board_posts board_posts_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_posts
    ADD CONSTRAINT board_posts_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: board_reads board_reads_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_reads
    ADD CONSTRAINT board_reads_post_id_fkey FOREIGN KEY (post_id) REFERENCES public.board_posts(id) ON DELETE CASCADE;


--
-- Name: board_reads board_reads_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_reads
    ADD CONSTRAINT board_reads_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: correction_proposals correction_proposals_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.correction_proposals
    ADD CONSTRAINT correction_proposals_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: correction_proposals correction_proposals_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.correction_proposals
    ADD CONSTRAINT correction_proposals_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: correction_proposals correction_proposals_resent_from_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.correction_proposals
    ADD CONSTRAINT correction_proposals_resent_from_fkey FOREIGN KEY (resent_from) REFERENCES public.correction_proposals(id) ON DELETE SET NULL;


--
-- Name: galaxy_ai_runs galaxy_ai_runs_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.galaxy_ai_runs
    ADD CONSTRAINT galaxy_ai_runs_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE SET NULL;


--
-- Name: galaxy_suggestions galaxy_suggestions_card_a_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.galaxy_suggestions
    ADD CONSTRAINT galaxy_suggestions_card_a_fkey FOREIGN KEY (card_a) REFERENCES public.kanban_cards(id) ON DELETE CASCADE;


--
-- Name: galaxy_suggestions galaxy_suggestions_card_b_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.galaxy_suggestions
    ADD CONSTRAINT galaxy_suggestions_card_b_fkey FOREIGN KEY (card_b) REFERENCES public.kanban_cards(id) ON DELETE CASCADE;


--
-- Name: galaxy_suggestions galaxy_suggestions_decided_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.galaxy_suggestions
    ADD CONSTRAINT galaxy_suggestions_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: galaxy_suggestions galaxy_suggestions_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.galaxy_suggestions
    ADD CONSTRAINT galaxy_suggestions_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE CASCADE;


--
-- Name: galaxy_wikis galaxy_wikis_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.galaxy_wikis
    ADD CONSTRAINT galaxy_wikis_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE CASCADE;


--
-- Name: group_projects group_projects_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.group_projects
    ADD CONSTRAINT group_projects_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: group_projects group_projects_first_seen_import_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.group_projects
    ADD CONSTRAINT group_projects_first_seen_import_id_fkey FOREIGN KEY (first_seen_import_id) REFERENCES public.master_imports(id) ON DELETE SET NULL;


--
-- Name: group_projects group_projects_last_seen_import_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.group_projects
    ADD CONSTRAINT group_projects_last_seen_import_id_fkey FOREIGN KEY (last_seen_import_id) REFERENCES public.master_imports(id) ON DELETE SET NULL;


--
-- Name: group_projects group_projects_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.group_projects
    ADD CONSTRAINT group_projects_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: group_projects group_projects_scope_owner_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.group_projects
    ADD CONSTRAINT group_projects_scope_owner_fkey FOREIGN KEY (scope_owner) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: invitations invitations_invited_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT invitations_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: kanban_cards kanban_cards_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_cards
    ADD CONSTRAINT kanban_cards_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE SET NULL;


--
-- Name: kanban_cards kanban_cards_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_cards
    ADD CONSTRAINT kanban_cards_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: kanban_cards kanban_cards_work_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_cards
    ADD CONSTRAINT kanban_cards_work_type_id_fkey FOREIGN KEY (work_type_id) REFERENCES public.work_types(id) ON DELETE SET NULL;


--
-- Name: kanban_merges kanban_merges_from_type_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_merges
    ADD CONSTRAINT kanban_merges_from_type_fkey FOREIGN KEY (from_type) REFERENCES public.work_types(id) ON DELETE CASCADE;


--
-- Name: kanban_merges kanban_merges_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_merges
    ADD CONSTRAINT kanban_merges_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE CASCADE;


--
-- Name: kanban_merges kanban_merges_to_type_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_merges
    ADD CONSTRAINT kanban_merges_to_type_fkey FOREIGN KEY (to_type) REFERENCES public.work_types(id) ON DELETE CASCADE;


--
-- Name: kanban_merges kanban_merges_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_merges
    ADD CONSTRAINT kanban_merges_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: kanban_moves kanban_moves_card_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_moves
    ADD CONSTRAINT kanban_moves_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.kanban_cards(id) ON DELETE CASCADE;


--
-- Name: kanban_moves kanban_moves_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kanban_moves
    ADD CONSTRAINT kanban_moves_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: leave_balances leave_balances_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_balances
    ADD CONSTRAINT leave_balances_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: leave_balances leave_balances_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_balances
    ADD CONSTRAINT leave_balances_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: leave_requests leave_requests_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_requests
    ADD CONSTRAINT leave_requests_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: leave_requests leave_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_requests
    ADD CONSTRAINT leave_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: master_imports master_imports_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_imports
    ADD CONSTRAINT master_imports_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: plan_events plan_events_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_events
    ADD CONSTRAINT plan_events_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: plan_events plan_events_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_events
    ADD CONSTRAINT plan_events_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE SET NULL;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: profiles profiles_manager_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_manager_id_fkey FOREIGN KEY (manager_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: project_aliases project_aliases_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_aliases
    ADD CONSTRAINT project_aliases_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: project_aliases project_aliases_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_aliases
    ADD CONSTRAINT project_aliases_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE CASCADE;


--
-- Name: project_aliases project_aliases_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_aliases
    ADD CONSTRAINT project_aliases_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: project_deletions project_deletions_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_deletions
    ADD CONSTRAINT project_deletions_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: project_deletions project_deletions_deleted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_deletions
    ADD CONSTRAINT project_deletions_deleted_by_fkey FOREIGN KEY (deleted_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: project_deletions project_deletions_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_deletions
    ADD CONSTRAINT project_deletions_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE SET NULL;


--
-- Name: project_deletions project_deletions_restored_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_deletions
    ADD CONSTRAINT project_deletions_restored_by_fkey FOREIGN KEY (restored_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: project_deletions project_deletions_scope_owner_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_deletions
    ADD CONSTRAINT project_deletions_scope_owner_fkey FOREIGN KEY (scope_owner) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: project_links project_links_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_links
    ADD CONSTRAINT project_links_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: project_links project_links_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_links
    ADD CONSTRAINT project_links_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.group_projects(id) ON DELETE CASCADE;


--
-- Name: project_share_requests project_share_requests_approver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_share_requests
    ADD CONSTRAINT project_share_requests_approver_id_fkey FOREIGN KEY (approver_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: project_share_requests project_share_requests_decided_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_share_requests
    ADD CONSTRAINT project_share_requests_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: project_share_requests project_share_requests_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_share_requests
    ADD CONSTRAINT project_share_requests_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE CASCADE;


--
-- Name: project_share_requests project_share_requests_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_share_requests
    ADD CONSTRAINT project_share_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: push_subscriptions push_subscriptions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: quick_link_notes quick_link_notes_link_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quick_link_notes
    ADD CONSTRAINT quick_link_notes_link_id_fkey FOREIGN KEY (link_id) REFERENCES public.quick_links(id) ON DELETE CASCADE;


--
-- Name: quick_link_notes quick_link_notes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quick_link_notes
    ADD CONSTRAINT quick_link_notes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: quick_links quick_links_source_link_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quick_links
    ADD CONSTRAINT quick_links_source_link_id_fkey FOREIGN KEY (source_link_id) REFERENCES public.project_links(id) ON DELETE SET NULL;


--
-- Name: quick_links quick_links_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quick_links
    ADD CONSTRAINT quick_links_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: task_moments task_moments_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_moments
    ADD CONSTRAINT task_moments_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: task_moments task_moments_card_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_moments
    ADD CONSTRAINT task_moments_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.kanban_cards(id) ON DELETE CASCADE;


--
-- Name: task_templates task_templates_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_templates
    ADD CONSTRAINT task_templates_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE SET NULL;


--
-- Name: task_templates task_templates_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_templates
    ADD CONSTRAINT task_templates_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: task_templates task_templates_work_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_templates
    ADD CONSTRAINT task_templates_work_type_id_fkey FOREIGN KEY (work_type_id) REFERENCES public.work_types(id) ON DELETE SET NULL;


--
-- Name: team_news team_news_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_news
    ADD CONSTRAINT team_news_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: team_news team_news_card_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_news
    ADD CONSTRAINT team_news_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.kanban_cards(id) ON DELETE CASCADE;


--
-- Name: team_news_reads team_news_reads_news_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_news_reads
    ADD CONSTRAINT team_news_reads_news_id_fkey FOREIGN KEY (news_id) REFERENCES public.team_news(id) ON DELETE CASCADE;


--
-- Name: team_news_reads team_news_reads_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_news_reads
    ADD CONSTRAINT team_news_reads_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: time_slots time_slots_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_slots
    ADD CONSTRAINT time_slots_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE SET NULL;


--
-- Name: time_slots time_slots_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_slots
    ADD CONSTRAINT time_slots_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: time_slots time_slots_work_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_slots
    ADD CONSTRAINT time_slots_work_type_id_fkey FOREIGN KEY (work_type_id) REFERENCES public.work_types(id) ON DELETE SET NULL;


--
-- Name: user_backgrounds user_backgrounds_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_backgrounds
    ADD CONSTRAINT user_backgrounds_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: wiki_comments wiki_comments_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wiki_comments
    ADD CONSTRAINT wiki_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: wiki_comments wiki_comments_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wiki_comments
    ADD CONSTRAINT wiki_comments_page_id_fkey FOREIGN KEY (page_id) REFERENCES public.wiki_pages(id) ON DELETE CASCADE;


--
-- Name: wiki_pages wiki_pages_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wiki_pages
    ADD CONSTRAINT wiki_pages_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: wiki_pages wiki_pages_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wiki_pages
    ADD CONSTRAINT wiki_pages_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE CASCADE;


--
-- Name: wiki_pages wiki_pages_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wiki_pages
    ADD CONSTRAINT wiki_pages_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.wiki_pages(id) ON DELETE SET NULL;


--
-- Name: work_days work_days_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_days
    ADD CONSTRAINT work_days_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: work_requests work_requests_card_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_requests
    ADD CONSTRAINT work_requests_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.kanban_cards(id) ON DELETE SET NULL;


--
-- Name: work_requests work_requests_from_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_requests
    ADD CONSTRAINT work_requests_from_id_fkey FOREIGN KEY (from_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: work_requests work_requests_group_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_requests
    ADD CONSTRAINT work_requests_group_project_id_fkey FOREIGN KEY (group_project_id) REFERENCES public.group_projects(id) ON DELETE SET NULL;


--
-- Name: work_requests work_requests_to_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_requests
    ADD CONSTRAINT work_requests_to_id_fkey FOREIGN KEY (to_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: work_requests work_requests_work_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_requests
    ADD CONSTRAINT work_requests_work_type_id_fkey FOREIGN KEY (work_type_id) REFERENCES public.work_types(id) ON DELETE SET NULL;


--
-- Name: access_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.access_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: access_requests access_requests_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY access_requests_insert ON public.access_requests FOR INSERT TO authenticated WITH CHECK (((requester_id = auth.uid()) AND (status = 'pending'::text) AND (decided_at IS NULL) AND (expires_at IS NULL) AND (public.current_app_role() = 'l1'::public.app_role) AND (EXISTS ( SELECT 1
   FROM public.profiles o
  WHERE ((o.id = access_requests.owner_id) AND (o.role = 'l2'::public.app_role))))));


--
-- Name: access_requests access_requests_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY access_requests_select ON public.access_requests FOR SELECT TO authenticated USING (((requester_id = auth.uid()) OR (owner_id = auth.uid()) OR public.is_admin()));


--
-- Name: ai_usage; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_usage ai_usage_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ai_usage_select ON public.ai_usage FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.is_admin()));


--
-- Name: project_aliases aliases_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY aliases_delete ON public.project_aliases FOR DELETE TO authenticated USING (((user_id = auth.uid()) OR public.is_admin()));


--
-- Name: project_aliases aliases_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY aliases_insert ON public.project_aliases FOR INSERT TO authenticated WITH CHECK (((created_by = auth.uid()) AND ((user_id = auth.uid()) OR ((user_id IS NULL) AND public.is_admin()))));


--
-- Name: project_aliases aliases_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY aliases_select ON public.project_aliases FOR SELECT TO authenticated USING (((user_id IS NULL) OR (user_id = auth.uid()) OR public.is_admin()));


--
-- Name: board_comments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.board_comments ENABLE ROW LEVEL SECURITY;

--
-- Name: board_comments board_comments_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY board_comments_delete ON public.board_comments FOR DELETE TO authenticated USING (((author_id = auth.uid()) OR public.is_admin()));


--
-- Name: board_comments board_comments_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY board_comments_insert ON public.board_comments FOR INSERT TO authenticated WITH CHECK ((author_id = auth.uid()));


--
-- Name: board_comments board_comments_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY board_comments_select ON public.board_comments FOR SELECT TO authenticated USING (true);


--
-- Name: board_post_edits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.board_post_edits ENABLE ROW LEVEL SECURITY;

--
-- Name: board_post_edits board_post_edits_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY board_post_edits_select ON public.board_post_edits FOR SELECT TO authenticated USING (true);


--
-- Name: board_posts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.board_posts ENABLE ROW LEVEL SECURITY;

--
-- Name: board_posts board_posts_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY board_posts_delete ON public.board_posts FOR DELETE TO authenticated USING (((author_id = auth.uid()) OR public.is_admin()));


--
-- Name: board_posts board_posts_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY board_posts_insert ON public.board_posts FOR INSERT TO authenticated WITH CHECK (((author_id = auth.uid()) AND (NOT pinned)));


--
-- Name: board_posts board_posts_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY board_posts_select ON public.board_posts FOR SELECT TO authenticated USING (true);


--
-- Name: board_posts board_posts_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY board_posts_update ON public.board_posts FOR UPDATE TO authenticated USING (((author_id = auth.uid()) OR public.is_admin() OR ('온보딩안내서'::text = ANY (tags)))) WITH CHECK (((author_id = auth.uid()) OR public.is_admin() OR ('온보딩안내서'::text = ANY (tags))));


--
-- Name: board_reads; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.board_reads ENABLE ROW LEVEL SECURITY;

--
-- Name: board_reads board_reads_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY board_reads_own ON public.board_reads TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


--
-- Name: correction_proposals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.correction_proposals ENABLE ROW LEVEL SECURITY;

--
-- Name: galaxy_ai_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.galaxy_ai_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: galaxy_ai_runs galaxy_ai_runs_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY galaxy_ai_runs_select ON public.galaxy_ai_runs FOR SELECT TO authenticated USING (public.is_admin());


--
-- Name: galaxy_suggestions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.galaxy_suggestions ENABLE ROW LEVEL SECURITY;

--
-- Name: galaxy_suggestions galaxy_suggestions_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY galaxy_suggestions_select ON public.galaxy_suggestions FOR SELECT TO authenticated USING (((EXISTS ( SELECT 1
   FROM public.kanban_cards c
  WHERE (c.id = galaxy_suggestions.card_a))) AND (EXISTS ( SELECT 1
   FROM public.kanban_cards c
  WHERE (c.id = galaxy_suggestions.card_b)))));


--
-- Name: galaxy_wikis; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.galaxy_wikis ENABLE ROW LEVEL SECURITY;

--
-- Name: group_projects; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.group_projects ENABLE ROW LEVEL SECURITY;

--
-- Name: group_projects group_projects_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY group_projects_select ON public.group_projects FOR SELECT TO authenticated USING (public.can_read_project(id, scope, scope_owner, created_by));


--
-- Name: group_projects group_projects_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY group_projects_write ON public.group_projects TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: invitations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

--
-- Name: invitations invitations_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY invitations_admin ON public.invitations TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: kanban_cards; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kanban_cards ENABLE ROW LEVEL SECURITY;

--
-- Name: kanban_cards kanban_cards_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY kanban_cards_select ON public.kanban_cards FOR SELECT TO authenticated USING ((user_id IN ( SELECT public.visible_user_ids() AS visible_user_ids)));


--
-- Name: kanban_cards kanban_cards_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY kanban_cards_write ON public.kanban_cards TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


--
-- Name: kanban_merges; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kanban_merges ENABLE ROW LEVEL SECURITY;

--
-- Name: kanban_merges kanban_merges_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY kanban_merges_select ON public.kanban_merges FOR SELECT TO authenticated USING ((user_id IN ( SELECT public.visible_user_ids() AS visible_user_ids)));


--
-- Name: kanban_moves; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kanban_moves ENABLE ROW LEVEL SECURITY;

--
-- Name: kanban_moves kanban_moves_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY kanban_moves_insert ON public.kanban_moves FOR INSERT TO authenticated WITH CHECK (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.kanban_cards c
  WHERE ((c.id = kanban_moves.card_id) AND (c.user_id = auth.uid()))))));


--
-- Name: kanban_moves kanban_moves_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY kanban_moves_select ON public.kanban_moves FOR SELECT TO authenticated USING ((user_id IN ( SELECT public.visible_user_ids() AS visible_user_ids)));


--
-- Name: leave_balances; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.leave_balances ENABLE ROW LEVEL SECURITY;

--
-- Name: leave_balances leave_balances_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY leave_balances_select ON public.leave_balances FOR SELECT TO authenticated USING (true);


--
-- Name: leave_requests leave_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY leave_delete ON public.leave_requests FOR DELETE TO authenticated USING (((user_id = auth.uid()) OR (created_by = auth.uid()) OR public.is_admin()));


--
-- Name: leave_requests leave_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY leave_insert ON public.leave_requests FOR INSERT TO authenticated WITH CHECK ((((user_id = auth.uid()) OR public.same_team(user_id) OR public.is_admin()) AND (created_by = auth.uid())));


--
-- Name: leave_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: leave_requests leave_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY leave_select ON public.leave_requests FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR (created_by = auth.uid()) OR public.is_admin()));


--
-- Name: leave_requests leave_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY leave_update ON public.leave_requests FOR UPDATE TO authenticated USING (((user_id = auth.uid()) OR (created_by = auth.uid()) OR public.is_admin())) WITH CHECK (((user_id = auth.uid()) OR (created_by = auth.uid()) OR public.is_admin()));


--
-- Name: master_imports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.master_imports ENABLE ROW LEVEL SECURITY;

--
-- Name: master_imports master_imports_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY master_imports_select ON public.master_imports FOR SELECT TO authenticated USING (true);


--
-- Name: nonwork_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.nonwork_items ENABLE ROW LEVEL SECURITY;

--
-- Name: nonwork_items nonwork_items_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY nonwork_items_select ON public.nonwork_items FOR SELECT TO authenticated USING (true);


--
-- Name: nonwork_items nonwork_items_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY nonwork_items_write ON public.nonwork_items TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: org_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.org_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: org_settings org_settings_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY org_settings_select ON public.org_settings FOR SELECT TO authenticated USING (true);


--
-- Name: org_settings org_settings_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY org_settings_update ON public.org_settings FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: plan_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.plan_events ENABLE ROW LEVEL SECURITY;

--
-- Name: plan_events plan_events_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY plan_events_delete ON public.plan_events FOR DELETE TO authenticated USING (((created_by = auth.uid()) OR public.is_admin() OR (public.current_app_role() = 'l3'::public.app_role)));


--
-- Name: plan_events plan_events_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY plan_events_insert ON public.plan_events FOR INSERT TO authenticated WITH CHECK ((created_by = auth.uid()));


--
-- Name: plan_events plan_events_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY plan_events_select ON public.plan_events FOR SELECT TO authenticated USING (true);


--
-- Name: plan_events plan_events_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY plan_events_update ON public.plan_events FOR UPDATE TO authenticated USING (((created_by = auth.uid()) OR public.is_admin() OR (public.current_app_role() = 'l3'::public.app_role))) WITH CHECK (((created_by = auth.uid()) OR public.is_admin() OR (public.current_app_role() = 'l3'::public.app_role)));


--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles profiles_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated USING (true);


--
-- Name: profiles profiles_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated USING (((id = auth.uid()) OR public.is_admin())) WITH CHECK (((id = auth.uid()) OR public.is_admin()));


--
-- Name: project_aliases; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_aliases ENABLE ROW LEVEL SECURITY;

--
-- Name: project_deletions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_deletions ENABLE ROW LEVEL SECURITY;

--
-- Name: project_deletions project_deletions_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_deletions_select ON public.project_deletions FOR SELECT TO authenticated USING ((public.is_admin() OR ((public.current_app_role() = 'l3'::public.app_role) AND ((deleted_by = auth.uid()) OR ((scope <> 'all'::text) AND (public.is_at_or_below(scope_owner, auth.uid()) OR public.is_at_or_below(created_by, auth.uid())))))));


--
-- Name: project_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_links ENABLE ROW LEVEL SECURITY;

--
-- Name: project_links project_links_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_links_delete ON public.project_links FOR DELETE TO authenticated USING (((created_by = auth.uid()) OR public.is_admin() OR (EXISTS ( SELECT 1
   FROM public.group_projects p
  WHERE ((p.id = project_links.project_id) AND (p.owner_id = auth.uid()))))));


--
-- Name: project_links project_links_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_links_insert ON public.project_links FOR INSERT TO authenticated WITH CHECK ((created_by = auth.uid()));


--
-- Name: project_links project_links_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_links_select ON public.project_links FOR SELECT TO authenticated USING (true);


--
-- Name: project_share_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_share_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: project_share_requests project_share_requests_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_share_requests_select ON public.project_share_requests FOR SELECT TO authenticated USING (((requested_by = auth.uid()) OR (approver_id = auth.uid()) OR public.is_admin()));


--
-- Name: correction_proposals proposals_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposals_delete ON public.correction_proposals FOR DELETE TO authenticated USING (((author_id = auth.uid()) AND (status = 'open'::text)));


--
-- Name: correction_proposals proposals_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposals_insert ON public.correction_proposals FOR INSERT TO authenticated WITH CHECK (((author_id = auth.uid()) AND (status = 'open'::text) AND (applied IS NULL) AND (answered_at IS NULL) AND (answer_note = ''::text) AND (author_read_at IS NULL) AND public.can_propose(auth.uid(), owner_id) AND ((resent_from IS NULL) OR public.can_resend_proposal(resent_from, owner_id))));


--
-- Name: correction_proposals proposals_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposals_select ON public.correction_proposals FOR SELECT TO authenticated USING (((owner_id = auth.uid()) OR (author_id = auth.uid()) OR public.is_admin()));


--
-- Name: push_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: push_subscriptions push_subscriptions_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY push_subscriptions_delete ON public.push_subscriptions FOR DELETE TO authenticated USING ((user_id = auth.uid()));


--
-- Name: push_subscriptions push_subscriptions_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY push_subscriptions_select ON public.push_subscriptions FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: quick_link_notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.quick_link_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: quick_link_notes quick_link_notes_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY quick_link_notes_delete ON public.quick_link_notes FOR DELETE TO authenticated USING (((user_id = auth.uid()) OR public.is_admin() OR (EXISTS ( SELECT 1
   FROM public.quick_links l
  WHERE ((l.id = quick_link_notes.link_id) AND (l.user_id = auth.uid()))))));


--
-- Name: quick_link_notes quick_link_notes_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY quick_link_notes_insert ON public.quick_link_notes FOR INSERT TO authenticated WITH CHECK (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.quick_links l
  WHERE (l.id = quick_link_notes.link_id)))));


--
-- Name: quick_link_notes quick_link_notes_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY quick_link_notes_select ON public.quick_link_notes FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.quick_links l
  WHERE (l.id = quick_link_notes.link_id))));


--
-- Name: quick_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.quick_links ENABLE ROW LEVEL SECURITY;

--
-- Name: quick_links quick_links_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY quick_links_delete ON public.quick_links FOR DELETE TO authenticated USING (((user_id = auth.uid()) OR ((team IS NOT NULL) AND public.is_admin())));


--
-- Name: quick_links quick_links_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY quick_links_insert ON public.quick_links FOR INSERT TO authenticated WITH CHECK (((user_id = auth.uid()) AND ((team IS NULL) OR ((public.my_team() <> ''::text) AND (team = public.my_team())))));


--
-- Name: quick_links quick_links_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY quick_links_select ON public.quick_links FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR ((team IS NOT NULL) AND ((team = public.my_team()) OR public.is_admin()))));


--
-- Name: quick_links quick_links_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY quick_links_update ON public.quick_links FOR UPDATE TO authenticated USING (((user_id = auth.uid()) OR ((team IS NOT NULL) AND public.is_admin()))) WITH CHECK (((user_id = auth.uid()) OR ((team IS NOT NULL) AND public.is_admin())));


--
-- Name: time_slots slots_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY slots_select ON public.time_slots FOR SELECT TO authenticated USING ((user_id IN ( SELECT public.visible_user_ids() AS visible_user_ids)));


--
-- Name: time_slots slots_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY slots_write ON public.time_slots TO authenticated USING (((user_id = auth.uid()) OR public.is_admin())) WITH CHECK (((user_id = auth.uid()) OR public.is_admin()));


--
-- Name: task_moments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_moments ENABLE ROW LEVEL SECURITY;

--
-- Name: task_moments task_moments_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_moments_delete ON public.task_moments FOR DELETE TO authenticated USING (((author_id = auth.uid()) OR public.is_admin()));


--
-- Name: task_moments task_moments_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_moments_insert ON public.task_moments FOR INSERT TO authenticated WITH CHECK (((author_id = auth.uid()) AND (ai_tags = '{}'::text[]) AND (ai_tagged_at IS NULL) AND (EXISTS ( SELECT 1
   FROM public.kanban_cards c
  WHERE (c.id = task_moments.card_id)))));


--
-- Name: task_moments task_moments_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_moments_select ON public.task_moments FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.kanban_cards c
  WHERE (c.id = task_moments.card_id))));


--
-- Name: task_moments task_moments_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_moments_update ON public.task_moments FOR UPDATE TO authenticated USING (((author_id = auth.uid()) OR public.is_admin())) WITH CHECK (((author_id = auth.uid()) OR public.is_admin()));


--
-- Name: task_templates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_templates ENABLE ROW LEVEL SECURITY;

--
-- Name: task_templates task_templates_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_templates_select ON public.task_templates FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: task_templates task_templates_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_templates_write ON public.task_templates TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


--
-- Name: team_news; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.team_news ENABLE ROW LEVEL SECURITY;

--
-- Name: team_news_reads; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.team_news_reads ENABLE ROW LEVEL SECURITY;

--
-- Name: team_news_reads team_news_reads_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY team_news_reads_insert ON public.team_news_reads FOR INSERT TO authenticated WITH CHECK (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.team_news n
  WHERE (n.id = team_news_reads.news_id)))));


--
-- Name: team_news_reads team_news_reads_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY team_news_reads_select ON public.team_news_reads FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: team_news team_news_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY team_news_select ON public.team_news FOR SELECT TO authenticated USING (((team IS NULL) OR (team = public.my_team())));


--
-- Name: time_slots; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.time_slots ENABLE ROW LEVEL SECURITY;

--
-- Name: user_backgrounds; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_backgrounds ENABLE ROW LEVEL SECURITY;

--
-- Name: user_backgrounds user_backgrounds_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_backgrounds_own ON public.user_backgrounds TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


--
-- Name: wiki_comments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.wiki_comments ENABLE ROW LEVEL SECURITY;

--
-- Name: wiki_comments wiki_comments_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY wiki_comments_delete ON public.wiki_comments FOR DELETE TO authenticated USING (((author_id = auth.uid()) OR public.is_admin()));


--
-- Name: wiki_comments wiki_comments_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY wiki_comments_insert ON public.wiki_comments FOR INSERT TO authenticated WITH CHECK ((author_id = auth.uid()));


--
-- Name: wiki_comments wiki_comments_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY wiki_comments_select ON public.wiki_comments FOR SELECT TO authenticated USING (true);


--
-- Name: wiki_pages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.wiki_pages ENABLE ROW LEVEL SECURITY;

--
-- Name: wiki_pages wiki_pages_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY wiki_pages_delete ON public.wiki_pages FOR DELETE TO authenticated USING (((author_id = auth.uid()) OR public.is_admin()));


--
-- Name: wiki_pages wiki_pages_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY wiki_pages_insert ON public.wiki_pages FOR INSERT TO authenticated WITH CHECK ((author_id = auth.uid()));


--
-- Name: wiki_pages wiki_pages_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY wiki_pages_select ON public.wiki_pages FOR SELECT TO authenticated USING (true);


--
-- Name: wiki_pages wiki_pages_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY wiki_pages_update ON public.wiki_pages FOR UPDATE TO authenticated USING (((author_id = auth.uid()) OR public.is_admin())) WITH CHECK (((author_id = auth.uid()) OR public.is_admin()));


--
-- Name: work_days; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.work_days ENABLE ROW LEVEL SECURITY;

--
-- Name: work_days work_days_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY work_days_select ON public.work_days FOR SELECT TO authenticated USING ((user_id IN ( SELECT public.visible_user_ids() AS visible_user_ids)));


--
-- Name: work_days work_days_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY work_days_write ON public.work_days TO authenticated USING (((user_id = auth.uid()) OR public.is_admin())) WITH CHECK (((user_id = auth.uid()) OR public.is_admin()));


--
-- Name: work_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.work_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: work_requests work_requests_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY work_requests_insert ON public.work_requests FOR INSERT TO authenticated WITH CHECK (((from_id = auth.uid()) AND (status = 'open'::text) AND (answer = ''::text) AND (answered_at IS NULL) AND (card_id IS NULL)));


--
-- Name: work_requests work_requests_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY work_requests_select ON public.work_requests FOR SELECT TO authenticated USING (((from_id = auth.uid()) OR (to_id = auth.uid()) OR (to_id IN ( SELECT public.visible_user_ids() AS visible_user_ids))));


--
-- Name: work_types; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.work_types ENABLE ROW LEVEL SECURITY;

--
-- Name: work_types work_types_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY work_types_select ON public.work_types FOR SELECT TO authenticated USING (true);


--
-- Name: work_types work_types_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY work_types_write ON public.work_types TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION add_group_project(p_name text, p_code text, p_kind public.project_kind, p_scope text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.add_group_project(p_name text, p_code text, p_kind public.project_kind, p_scope text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.add_group_project(p_name text, p_code text, p_kind public.project_kind, p_scope text) TO authenticated;
GRANT ALL ON FUNCTION public.add_group_project(p_name text, p_code text, p_kind public.project_kind, p_scope text) TO service_role;


--
-- Name: FUNCTION ai_begin(p_user uuid, p_owner uuid, p_work_date date, p_model text, p_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ai_begin(p_user uuid, p_owner uuid, p_work_date date, p_model text, p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ai_begin(p_user uuid, p_owner uuid, p_work_date date, p_model text, p_limit integer) TO service_role;


--
-- Name: FUNCTION ai_key_hint(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ai_key_hint() FROM PUBLIC;
GRANT ALL ON FUNCTION public.ai_key_hint() TO authenticated;
GRANT ALL ON FUNCTION public.ai_key_hint() TO service_role;


--
-- Name: FUNCTION answer_proposal(p_id uuid, p_applied integer[], p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.answer_proposal(p_id uuid, p_applied integer[], p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.answer_proposal(p_id uuid, p_applied integer[], p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.answer_proposal(p_id uuid, p_applied integer[], p_note text) TO service_role;


--
-- Name: FUNCTION answer_request(p_id uuid, p_status text, p_answer text, p_card uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.answer_request(p_id uuid, p_status text, p_answer text, p_card uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.answer_request(p_id uuid, p_status text, p_answer text, p_card uuid) TO authenticated;
GRANT ALL ON FUNCTION public.answer_request(p_id uuid, p_status text, p_answer text, p_card uuid) TO service_role;


--
-- Name: FUNCTION apply_master_import(p_file_name text, p_source text, p_content_hash text, p_rows jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.apply_master_import(p_file_name text, p_source text, p_content_hash text, p_rows jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.apply_master_import(p_file_name text, p_source text, p_content_hash text, p_rows jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.apply_master_import(p_file_name text, p_source text, p_content_hash text, p_rows jsonb) TO service_role;


--
-- Name: FUNCTION board_post_reads(p_post uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.board_post_reads(p_post uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.board_post_reads(p_post uuid) TO authenticated;
GRANT ALL ON FUNCTION public.board_post_reads(p_post uuid) TO service_role;


--
-- Name: FUNCTION board_posts_edit_log(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.board_posts_edit_log() FROM PUBLIC;
GRANT ALL ON FUNCTION public.board_posts_edit_log() TO service_role;


--
-- Name: FUNCTION board_posts_keep(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.board_posts_keep() TO authenticated;
GRANT ALL ON FUNCTION public.board_posts_keep() TO service_role;


--
-- Name: FUNCTION board_posts_news(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.board_posts_news() FROM PUBLIC;
GRANT ALL ON FUNCTION public.board_posts_news() TO service_role;


--
-- Name: FUNCTION can_check_board_reads(p_post uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_check_board_reads(p_post uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_check_board_reads(p_post uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_check_board_reads(p_post uuid) TO service_role;


--
-- Name: FUNCTION can_delete_project(p_scope text, p_owner uuid, p_creator uuid, p_system_key text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_delete_project(p_scope text, p_owner uuid, p_creator uuid, p_system_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_delete_project(p_scope text, p_owner uuid, p_creator uuid, p_system_key text) TO authenticated;
GRANT ALL ON FUNCTION public.can_delete_project(p_scope text, p_owner uuid, p_creator uuid, p_system_key text) TO service_role;


--
-- Name: FUNCTION can_edit_project(p_scope text, p_owner uuid, p_creator uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_edit_project(p_scope text, p_owner uuid, p_creator uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_edit_project(p_scope text, p_owner uuid, p_creator uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_edit_project(p_scope text, p_owner uuid, p_creator uuid) TO service_role;


--
-- Name: FUNCTION can_manage_project(p_scope text, p_owner uuid, p_creator uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_manage_project(p_scope text, p_owner uuid, p_creator uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_manage_project(p_scope text, p_owner uuid, p_creator uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_manage_project(p_scope text, p_owner uuid, p_creator uuid) TO service_role;


--
-- Name: FUNCTION can_propose(p_author uuid, p_owner uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_propose(p_author uuid, p_owner uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_propose(p_author uuid, p_owner uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_propose(p_author uuid, p_owner uuid) TO service_role;


--
-- Name: FUNCTION can_read_project(p_id uuid, p_scope text, p_owner uuid, p_creator uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_read_project(p_id uuid, p_scope text, p_owner uuid, p_creator uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_read_project(p_id uuid, p_scope text, p_owner uuid, p_creator uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_read_project(p_id uuid, p_scope text, p_owner uuid, p_creator uuid) TO service_role;


--
-- Name: FUNCTION can_resend_proposal(p_from uuid, p_owner uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_resend_proposal(p_from uuid, p_owner uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_resend_proposal(p_from uuid, p_owner uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_resend_proposal(p_from uuid, p_owner uuid) TO service_role;


--
-- Name: FUNCTION cancel_request(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cancel_request(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cancel_request(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.cancel_request(p_id uuid) TO service_role;


--
-- Name: TABLE kanban_cards; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.kanban_cards TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.kanban_cards TO service_role;


--
-- Name: FUNCTION card_place(c public.kanban_cards); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.card_place(c public.kanban_cards) FROM PUBLIC;
GRANT ALL ON FUNCTION public.card_place(c public.kanban_cards) TO service_role;


--
-- Name: FUNCTION close_request(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.close_request(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.close_request(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.close_request(p_id uuid) TO service_role;


--
-- Name: FUNCTION current_app_role(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.current_app_role() FROM PUBLIC;
GRANT ALL ON FUNCTION public.current_app_role() TO authenticated;
GRANT ALL ON FUNCTION public.current_app_role() TO service_role;


--
-- Name: FUNCTION decide_access_request(p_id uuid, p_approve boolean, p_hours integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.decide_access_request(p_id uuid, p_approve boolean, p_hours integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.decide_access_request(p_id uuid, p_approve boolean, p_hours integer) TO authenticated;
GRANT ALL ON FUNCTION public.decide_access_request(p_id uuid, p_approve boolean, p_hours integer) TO service_role;


--
-- Name: FUNCTION decide_galaxy_suggestion(p_id uuid, p_status text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.decide_galaxy_suggestion(p_id uuid, p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.decide_galaxy_suggestion(p_id uuid, p_status text) TO authenticated;
GRANT ALL ON FUNCTION public.decide_galaxy_suggestion(p_id uuid, p_status text) TO service_role;


--
-- Name: FUNCTION decide_project_share(p_id uuid, p_approve boolean, p_all boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.decide_project_share(p_id uuid, p_approve boolean, p_all boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.decide_project_share(p_id uuid, p_approve boolean, p_all boolean) TO authenticated;
GRANT ALL ON FUNCTION public.decide_project_share(p_id uuid, p_approve boolean, p_all boolean) TO service_role;


--
-- Name: FUNCTION default_id_code(p_name text, p_kind text, p_system_key text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.default_id_code(p_name text, p_kind text, p_system_key text) TO authenticated;
GRANT ALL ON FUNCTION public.default_id_code(p_name text, p_kind text, p_system_key text) TO service_role;


--
-- Name: FUNCTION delete_push_subscription(p_endpoint text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.delete_push_subscription(p_endpoint text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_push_subscription(p_endpoint text) TO authenticated;
GRANT ALL ON FUNCTION public.delete_push_subscription(p_endpoint text) TO service_role;


--
-- Name: FUNCTION get_ai_key(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_ai_key() FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_ai_key() TO service_role;


--
-- Name: FUNCTION get_push_setting(p_key text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_push_setting(p_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_push_setting(p_key text) TO service_role;


--
-- Name: FUNCTION get_teams_webhook(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_teams_webhook() FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_teams_webhook() TO service_role;


--
-- Name: FUNCTION group_projects_id_code(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.group_projects_id_code() TO authenticated;
GRANT ALL ON FUNCTION public.group_projects_id_code() TO service_role;


--
-- Name: FUNCTION group_projects_log_hidden(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.group_projects_log_hidden() TO authenticated;
GRANT ALL ON FUNCTION public.group_projects_log_hidden() TO service_role;


--
-- Name: FUNCTION group_projects_scope_rules(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.group_projects_scope_rules() TO authenticated;
GRANT ALL ON FUNCTION public.group_projects_scope_rules() TO service_role;


--
-- Name: FUNCTION guard_profile_update(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guard_profile_update() FROM PUBLIC;
GRANT ALL ON FUNCTION public.guard_profile_update() TO authenticated;
GRANT ALL ON FUNCTION public.guard_profile_update() TO service_role;


--
-- Name: FUNCTION handle_new_user(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
GRANT ALL ON FUNCTION public.handle_new_user() TO authenticated;
GRANT ALL ON FUNCTION public.handle_new_user() TO service_role;


--
-- Name: FUNCTION init_push_setting(p_key text, p_value text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.init_push_setting(p_key text, p_value text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.init_push_setting(p_key text, p_value text) TO service_role;


--
-- Name: FUNCTION is_admin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_admin() TO authenticated;
GRANT ALL ON FUNCTION public.is_admin() TO service_role;


--
-- Name: FUNCTION is_at_or_below(p_person uuid, p_anchor uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_at_or_below(p_person uuid, p_anchor uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_at_or_below(p_person uuid, p_anchor uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_at_or_below(p_person uuid, p_anchor uuid) TO service_role;


--
-- Name: FUNCTION kanban_cards_deleted_news(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.kanban_cards_deleted_news() FROM PUBLIC;
GRANT ALL ON FUNCTION public.kanban_cards_deleted_news() TO service_role;


--
-- Name: FUNCTION kanban_cards_news(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.kanban_cards_news() FROM PUBLIC;
GRANT ALL ON FUNCTION public.kanban_cards_news() TO service_role;


--
-- Name: FUNCTION kanban_cards_project_no(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.kanban_cards_project_no() TO authenticated;
GRANT ALL ON FUNCTION public.kanban_cards_project_no() TO service_role;


--
-- Name: FUNCTION kanban_moves_news(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.kanban_moves_news() FROM PUBLIC;
GRANT ALL ON FUNCTION public.kanban_moves_news() TO service_role;


--
-- Name: FUNCTION leave_requests_keep(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.leave_requests_keep() TO authenticated;
GRANT ALL ON FUNCTION public.leave_requests_keep() TO service_role;


--
-- Name: FUNCTION leave_requests_news(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.leave_requests_news() FROM PUBLIC;
GRANT ALL ON FUNCTION public.leave_requests_news() TO service_role;


--
-- Name: FUNCTION list_team_leave(p_from date, p_to date, p_users uuid[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.list_team_leave(p_from date, p_to date, p_users uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.list_team_leave(p_from date, p_to date, p_users uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.list_team_leave(p_from date, p_to date, p_users uuid[]) TO service_role;


--
-- Name: FUNCTION mark_proposals_read(p_ids uuid[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mark_proposals_read(p_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mark_proposals_read(p_ids uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.mark_proposals_read(p_ids uuid[]) TO service_role;


--
-- Name: FUNCTION merge_kanban_cards(p_from uuid, p_to uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merge_kanban_cards(p_from uuid, p_to uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merge_kanban_cards(p_from uuid, p_to uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merge_kanban_cards(p_from uuid, p_to uuid) TO service_role;


--
-- Name: FUNCTION moment_tags_ok(t text[]); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.moment_tags_ok(t text[]) TO authenticated;
GRANT ALL ON FUNCTION public.moment_tags_ok(t text[]) TO service_role;


--
-- Name: FUNCTION my_team(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.my_team() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_team() TO authenticated;
GRANT ALL ON FUNCTION public.my_team() TO service_role;


--
-- Name: FUNCTION plan_events_keep(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.plan_events_keep() TO authenticated;
GRANT ALL ON FUNCTION public.plan_events_keep() TO service_role;


--
-- Name: FUNCTION project_name_key(p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.project_name_key(p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.project_name_key(p_name text) TO authenticated;
GRANT ALL ON FUNCTION public.project_name_key(p_name text) TO service_role;


--
-- Name: FUNCTION quick_links_keep(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.quick_links_keep() TO authenticated;
GRANT ALL ON FUNCTION public.quick_links_keep() TO service_role;


--
-- Name: FUNCTION quick_links_news(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.quick_links_news() FROM PUBLIC;
GRANT ALL ON FUNCTION public.quick_links_news() TO service_role;


--
-- Name: FUNCTION remember_sheet_name(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.remember_sheet_name() FROM PUBLIC;
GRANT ALL ON FUNCTION public.remember_sheet_name() TO authenticated;
GRANT ALL ON FUNCTION public.remember_sheet_name() TO service_role;


--
-- Name: FUNCTION remove_group_project(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.remove_group_project(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.remove_group_project(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.remove_group_project(p_id uuid) TO service_role;


--
-- Name: FUNCTION remove_work_type(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.remove_work_type(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.remove_work_type(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.remove_work_type(p_id uuid) TO service_role;


--
-- Name: FUNCTION rename_group_project(p_id uuid, p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rename_group_project(p_id uuid, p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rename_group_project(p_id uuid, p_name text) TO authenticated;
GRANT ALL ON FUNCTION public.rename_group_project(p_id uuid, p_name text) TO service_role;


--
-- Name: FUNCTION rename_task(p_card uuid, p_description text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rename_task(p_card uuid, p_description text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rename_task(p_card uuid, p_description text) TO authenticated;
GRANT ALL ON FUNCTION public.rename_task(p_card uuid, p_description text) TO service_role;


--
-- Name: FUNCTION renotify_board_post(p_post uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.renotify_board_post(p_post uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.renotify_board_post(p_post uuid) TO authenticated;
GRANT ALL ON FUNCTION public.renotify_board_post(p_post uuid) TO service_role;


--
-- Name: FUNCTION reorder_group_projects(p_updates jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reorder_group_projects(p_updates jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reorder_group_projects(p_updates jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.reorder_group_projects(p_updates jsonb) TO service_role;


--
-- Name: FUNCTION request_project_share(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.request_project_share(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.request_project_share(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.request_project_share(p_id uuid) TO service_role;


--
-- Name: FUNCTION request_role(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.request_role() FROM PUBLIC;
GRANT ALL ON FUNCTION public.request_role() TO authenticated;
GRANT ALL ON FUNCTION public.request_role() TO service_role;


--
-- Name: FUNCTION restore_group_project(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.restore_group_project(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.restore_group_project(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.restore_group_project(p_id uuid) TO service_role;


--
-- Name: FUNCTION retag_tasks(p_cards uuid[], p_project uuid, p_label text, p_type uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.retag_tasks(p_cards uuid[], p_project uuid, p_label text, p_type uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.retag_tasks(p_cards uuid[], p_project uuid, p_label text, p_type uuid) TO authenticated;
GRANT ALL ON FUNCTION public.retag_tasks(p_cards uuid[], p_project uuid, p_label text, p_type uuid) TO service_role;


--
-- Name: FUNCTION same_team(p_user uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.same_team(p_user uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.same_team(p_user uuid) TO authenticated;
GRANT ALL ON FUNCTION public.same_team(p_user uuid) TO service_role;


--
-- Name: FUNCTION save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text) TO authenticated;
GRANT ALL ON FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text) TO service_role;


--
-- Name: FUNCTION set_ai_key(p_key text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_ai_key(p_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_ai_key(p_key text) TO authenticated;
GRANT ALL ON FUNCTION public.set_ai_key(p_key text) TO service_role;


--
-- Name: FUNCTION set_board_pin(p_id uuid, p_pinned boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_board_pin(p_id uuid, p_pinned boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_board_pin(p_id uuid, p_pinned boolean) TO authenticated;
GRANT ALL ON FUNCTION public.set_board_pin(p_id uuid, p_pinned boolean) TO service_role;


--
-- Name: FUNCTION set_hire_date(p_user uuid, p_hire date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_hire_date(p_user uuid, p_hire date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_hire_date(p_user uuid, p_hire date) TO authenticated;
GRANT ALL ON FUNCTION public.set_hire_date(p_user uuid, p_hire date) TO service_role;


--
-- Name: FUNCTION set_leave_balance(p_user uuid, p_date date, p_days numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_leave_balance(p_user uuid, p_date date, p_days numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_leave_balance(p_user uuid, p_date date, p_days numeric) TO authenticated;
GRANT ALL ON FUNCTION public.set_leave_balance(p_user uuid, p_date date, p_days numeric) TO service_role;


--
-- Name: FUNCTION set_project_id_code(p_id uuid, p_code text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_project_id_code(p_id uuid, p_code text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_project_id_code(p_id uuid, p_code text) TO authenticated;
GRANT ALL ON FUNCTION public.set_project_id_code(p_id uuid, p_code text) TO service_role;


--
-- Name: FUNCTION set_project_scope(p_id uuid, p_scope text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_project_scope(p_id uuid, p_scope text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_project_scope(p_id uuid, p_scope text) TO authenticated;
GRANT ALL ON FUNCTION public.set_project_scope(p_id uuid, p_scope text) TO service_role;


--
-- Name: FUNCTION set_teams_webhook(p_url text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_teams_webhook(p_url text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_teams_webhook(p_url text) TO authenticated;
GRANT ALL ON FUNCTION public.set_teams_webhook(p_url text) TO service_role;


--
-- Name: FUNCTION share_quick_link(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.share_quick_link(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.share_quick_link(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.share_quick_link(p_id uuid) TO service_role;


--
-- Name: FUNCTION task_moments_guard(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.task_moments_guard() TO authenticated;
GRANT ALL ON FUNCTION public.task_moments_guard() TO service_role;


--
-- Name: FUNCTION task_moments_seq(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.task_moments_seq() TO authenticated;
GRANT ALL ON FUNCTION public.task_moments_seq() TO service_role;


--
-- Name: FUNCTION team_of(p_user uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.team_of(p_user uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.team_of(p_user uuid) TO service_role;


--
-- Name: FUNCTION teams_webhook_hint(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.teams_webhook_hint() FROM PUBLIC;
GRANT ALL ON FUNCTION public.teams_webhook_hint() TO authenticated;
GRANT ALL ON FUNCTION public.teams_webhook_hint() TO service_role;


--
-- Name: FUNCTION touch_updated_at(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.touch_updated_at() FROM PUBLIC;
GRANT ALL ON FUNCTION public.touch_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.touch_updated_at() TO service_role;


--
-- Name: FUNCTION undo_kanban_merge(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.undo_kanban_merge(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.undo_kanban_merge(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.undo_kanban_merge(p_id uuid) TO service_role;


--
-- Name: FUNCTION unique_id_code(p_base text, p_except uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.unique_id_code(p_base text, p_except uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.unique_id_code(p_base text, p_except uuid) TO authenticated;
GRANT ALL ON FUNCTION public.unique_id_code(p_base text, p_except uuid) TO service_role;


--
-- Name: FUNCTION update_board_post(p_id uuid, p_title text, p_body jsonb, p_body_text text, p_tags text[], p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.update_board_post(p_id uuid, p_title text, p_body jsonb, p_body_text text, p_tags text[], p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.update_board_post(p_id uuid, p_title text, p_body jsonb, p_body_text text, p_tags text[], p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.update_board_post(p_id uuid, p_title text, p_body jsonb, p_body_text text, p_tags text[], p_note text) TO service_role;


--
-- Name: FUNCTION visible_user_ids(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.visible_user_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION public.visible_user_ids() TO authenticated;
GRANT ALL ON FUNCTION public.visible_user_ids() TO service_role;


--
-- Name: FUNCTION wiki_pages_guard(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.wiki_pages_guard() TO authenticated;
GRANT ALL ON FUNCTION public.wiki_pages_guard() TO service_role;


--
-- Name: FUNCTION wiki_pages_news(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.wiki_pages_news() TO authenticated;
GRANT ALL ON FUNCTION public.wiki_pages_news() TO service_role;


--
-- Name: FUNCTION work_requests_news(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.work_requests_news() FROM PUBLIC;
GRANT ALL ON FUNCTION public.work_requests_news() TO service_role;


--
-- Name: TABLE access_requests; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.access_requests TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.access_requests TO service_role;


--
-- Name: TABLE ai_usage; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.ai_usage TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.ai_usage TO service_role;


--
-- Name: SEQUENCE ai_usage_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,USAGE ON SEQUENCE public.ai_usage_id_seq TO authenticated;
GRANT SELECT,USAGE ON SEQUENCE public.ai_usage_id_seq TO service_role;


--
-- Name: TABLE board_comments; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.board_comments TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.board_comments TO service_role;


--
-- Name: TABLE board_post_edits; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.board_post_edits TO service_role;
GRANT SELECT ON TABLE public.board_post_edits TO authenticated;


--
-- Name: TABLE board_posts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.board_posts TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.board_posts TO service_role;


--
-- Name: TABLE board_reads; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.board_reads TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.board_reads TO service_role;


--
-- Name: TABLE correction_proposals; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.correction_proposals TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.correction_proposals TO service_role;


--
-- Name: TABLE galaxy_ai_runs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.galaxy_ai_runs TO service_role;
GRANT SELECT ON TABLE public.galaxy_ai_runs TO authenticated;


--
-- Name: SEQUENCE galaxy_ai_runs_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,USAGE ON SEQUENCE public.galaxy_ai_runs_id_seq TO authenticated;
GRANT SELECT,USAGE ON SEQUENCE public.galaxy_ai_runs_id_seq TO service_role;


--
-- Name: TABLE galaxy_suggestions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.galaxy_suggestions TO service_role;
GRANT SELECT ON TABLE public.galaxy_suggestions TO authenticated;


--
-- Name: TABLE galaxy_wikis; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.galaxy_wikis TO service_role;


--
-- Name: TABLE group_projects; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.group_projects TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.group_projects TO service_role;


--
-- Name: TABLE invitations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.invitations TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.invitations TO service_role;


--
-- Name: SEQUENCE kanban_cards_task_no_seq; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,USAGE ON SEQUENCE public.kanban_cards_task_no_seq TO authenticated;
GRANT SELECT,USAGE ON SEQUENCE public.kanban_cards_task_no_seq TO service_role;


--
-- Name: TABLE kanban_merges; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.kanban_merges TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.kanban_merges TO service_role;


--
-- Name: TABLE kanban_moves; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.kanban_moves TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.kanban_moves TO service_role;


--
-- Name: SEQUENCE kanban_moves_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,USAGE ON SEQUENCE public.kanban_moves_id_seq TO authenticated;
GRANT SELECT,USAGE ON SEQUENCE public.kanban_moves_id_seq TO service_role;


--
-- Name: TABLE leave_balances; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.leave_balances TO service_role;
GRANT SELECT ON TABLE public.leave_balances TO authenticated;


--
-- Name: TABLE leave_requests; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.leave_requests TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.leave_requests TO service_role;


--
-- Name: TABLE master_imports; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.master_imports TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.master_imports TO service_role;


--
-- Name: TABLE nonwork_items; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.nonwork_items TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.nonwork_items TO service_role;


--
-- Name: TABLE org_settings; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.org_settings TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.org_settings TO service_role;


--
-- Name: TABLE plan_events; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.plan_events TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.plan_events TO service_role;


--
-- Name: TABLE profiles; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.profiles TO service_role;


--
-- Name: TABLE project_aliases; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.project_aliases TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.project_aliases TO service_role;


--
-- Name: TABLE project_deletions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.project_deletions TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.project_deletions TO service_role;


--
-- Name: TABLE project_links; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.project_links TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.project_links TO service_role;


--
-- Name: TABLE project_share_requests; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.project_share_requests TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.project_share_requests TO service_role;


--
-- Name: TABLE push_subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,DELETE ON TABLE public.push_subscriptions TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.push_subscriptions TO service_role;


--
-- Name: TABLE quick_link_notes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE ON TABLE public.quick_link_notes TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.quick_link_notes TO service_role;


--
-- Name: TABLE quick_links; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.quick_links TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.quick_links TO service_role;


--
-- Name: TABLE task_moments; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_moments TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_moments TO service_role;


--
-- Name: TABLE task_templates; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_templates TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_templates TO service_role;


--
-- Name: TABLE team_news; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.team_news TO service_role;
GRANT SELECT ON TABLE public.team_news TO authenticated;


--
-- Name: TABLE team_news_reads; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.team_news_reads TO service_role;
GRANT SELECT,INSERT ON TABLE public.team_news_reads TO authenticated;


--
-- Name: TABLE time_slots; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.time_slots TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.time_slots TO service_role;


--
-- Name: TABLE user_backgrounds; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.user_backgrounds TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.user_backgrounds TO service_role;


--
-- Name: TABLE wiki_comments; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.wiki_comments TO service_role;
GRANT SELECT,INSERT,DELETE ON TABLE public.wiki_comments TO authenticated;


--
-- Name: TABLE wiki_pages; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.wiki_pages TO service_role;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.wiki_pages TO authenticated;


--
-- Name: TABLE work_days; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.work_days TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.work_days TO service_role;


--
-- Name: TABLE work_requests; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.work_requests TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.work_requests TO service_role;


--
-- Name: TABLE work_types; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.work_types TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.work_types TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT,USAGE ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT,USAGE ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT,INSERT,DELETE,UPDATE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT,INSERT,DELETE,UPDATE ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--


