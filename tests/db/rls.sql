-- Behaviour tests for 0001_init.sql / 0002_seed.sql. Run via scripts/test-db.sh.
-- Users: a = admin (first user), c = L1 ("member"), d = L2 ("viewer" before 0009), e = L1 ("member2")

-- ── Seed ─────────────────────────────────────────────────────────────────────
select pg_temp.check((select count(*) from group_projects where kind = 'timelog') = 7, 'seed: 7 timelog rows');
select pg_temp.check((select count(*) from group_projects where kind = 'local_section') = 7, 'seed: 7 local sections');
select pg_temp.check((select count(*) from project_aliases) = 4, 'seed: 4 aliases');
select pg_temp.check((select count(*) from org_settings) = 1, 'seed: org settings row');

-- ── Sign-up rules ────────────────────────────────────────────────────────────
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'admin@example.com');
select pg_temp.check((select role from profiles where email = 'admin@example.com') = 'admin', 'first user becomes admin');

select pg_temp.expect_error(
  $$insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b', 'stranger@example.com')$$,
  'uninvited sign-up is rejected');

insert into invitations (email, role) values
  ('member@example.com', 'l1'), ('viewer@example.com', 'l2'), ('member2@example.com', 'l1');
select pg_temp.expect_error($$insert into invitations (email) values ('Mixed@Example.com')$$, 'invitation e-mails must be lower-case');
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000c', 'member@example.com', '{"name":"Min"}'),
  ('00000000-0000-0000-0000-00000000000d', 'Viewer@Example.com', '{}'),
  ('00000000-0000-0000-0000-00000000000e', 'member2@example.com', '{}');
select pg_temp.check((select role from profiles where lower(email) = 'viewer@example.com') = 'l2', 'invited role applied (case-insensitive e-mail)');
select pg_temp.check((select name from profiles where email = 'member@example.com') = 'Min', 'name taken from metadata');
select pg_temp.check((select name from profiles where email = 'member2@example.com') = 'member2', 'name falls back to e-mail local part');
select pg_temp.check((select count(*) from invitations where status = 'accepted') = 3, 'invitations marked accepted');

-- ── Member ───────────────────────────────────────────────────────────────────
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');

select pg_temp.check(pg_temp.affected($$update profiles set name = 'Min Seo', work_start = '08:00' where id = '00000000-0000-0000-0000-00000000000c'$$) = 1, 'member edits own profile');
select pg_temp.expect_error($$update profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000c'$$, 'member cannot promote self');
select pg_temp.check(pg_temp.affected($$update profiles set name = 'x' where id = '00000000-0000-0000-0000-00000000000e'$$) = 0, 'member cannot edit others');
select pg_temp.check((select count(*) from profiles) = 4, 'member sees the team');

insert into time_slots (user_id, work_date, slot_index, label) values ('00000000-0000-0000-0000-00000000000c', '2026-11-16', 15, '일반');
select pg_temp.expect_error($$insert into time_slots (user_id, work_date, slot_index) values ('00000000-0000-0000-0000-00000000000e', '2026-11-16', 15)$$, 'member cannot write others'' slots');
insert into leave_requests (user_id, leave_type, start_date, end_date, hours_per_day) values ('00000000-0000-0000-0000-00000000000c', 'annual', '2026-11-20', '2026-11-20', 8);

select pg_temp.expect_error($$insert into group_projects (name, kind) values ('X', 'project')$$, 'member cannot add group projects');
select pg_temp.expect_error($$select apply_master_import('m.xlsx', 'manual', 'h0', '[]'::jsonb)$$, 'member cannot import master');
select pg_temp.check(pg_temp.affected($$update org_settings set ai_enabled = true where id = 1$$) = 0, 'member cannot change org settings');

-- L1: personal aliases only (0009)
insert into project_aliases (group_project_id, alias, created_by, user_id)
  select id, '워크램프', '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c' from group_projects where system_key = 'general';
select pg_temp.expect_error($$insert into project_aliases (group_project_id, alias, created_by) select id, '팀별칭', '00000000-0000-0000-0000-00000000000c' from group_projects where system_key = 'general'$$, 'L1 cannot add a team alias');
select pg_temp.expect_error($$insert into project_aliases (group_project_id, alias, created_by, user_id) select id, 'x', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a' from group_projects where system_key = 'general'$$, 'L1 cannot add an alias as someone else');
select pg_temp.expect_error($$insert into project_aliases (group_project_id, alias, created_by, user_id) select id, ' 워크램프', '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c' from group_projects where system_key = 'meeting'$$, 'duplicate personal alias (same name key) rejected');
select pg_temp.check(pg_temp.affected($$delete from project_aliases where alias = '일반'$$) = 0, 'member cannot delete seeded alias');
select pg_temp.check((select count(*) from invitations) = 0, 'member cannot read invitations');

reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
insert into time_slots (user_id, work_date, slot_index, label) values ('00000000-0000-0000-0000-00000000000e', '2026-11-16', 16, '회의');

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from time_slots) = 1, 'member only sees own slots');
select pg_temp.check((select count(*) from leave_requests) = 1, 'member sees own leave');

-- ── L2 (same rights as L1 for now, 0009) ───────────────────────────────────────
select pg_temp.login('00000000-0000-0000-0000-00000000000d');
select pg_temp.check((select count(*) from time_slots) = 0, 'L2 sees only own slots (none yet)');
insert into time_slots (user_id, work_date, slot_index, label) values ('00000000-0000-0000-0000-00000000000d', '2026-11-16', 15, '지원');
select pg_temp.check((select count(*) from time_slots) = 1, 'L2 logs own time');
select pg_temp.check(not exists (select 1 from project_aliases where alias = '워크램프'), 'L2 cannot see an L1''s personal alias');
select pg_temp.check((select count(*) from project_aliases where user_id is null) = 4, 'L2 sees the team aliases');
insert into project_aliases (group_project_id, alias, created_by, user_id)
  select id, '워크램프', '00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d' from group_projects where system_key = 'meeting';
select pg_temp.check(exists (select 1 from project_aliases where alias = '워크램프' and user_id = '00000000-0000-0000-0000-00000000000d'), 'the same personal alias text is fine for another user');
select pg_temp.check(pg_temp.affected($$delete from project_aliases where alias = '회의'$$) = 0, 'L2 cannot delete a team alias');

-- ── Admin ────────────────────────────────────────────────────────────────────
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from time_slots) = 3, 'admin reads all slots');
select pg_temp.check((select count(*) from project_aliases where user_id is not null) = 2, 'admin sees personal aliases (to read everyone''s time)');
select pg_temp.check(pg_temp.affected($$update time_slots set description = 'fixed' where user_id = '00000000-0000-0000-0000-00000000000c'$$) = 1, 'admin can fix others'' slots');
select pg_temp.check(pg_temp.affected($$update profiles set role = 'l3', can_export = false where id = '00000000-0000-0000-0000-00000000000e'$$) = 1, 'admin changes levels (L3)');
select pg_temp.expect_error($$update profiles set role = 'l1' where id = '00000000-0000-0000-0000-00000000000a'$$, 'last admin cannot be demoted');
select pg_temp.check(pg_temp.affected($$update org_settings set ai_enabled = true where id = 1$$) = 1, 'admin changes org settings');
select pg_temp.check(pg_temp.affected($$delete from project_aliases where alias = '워크램프'$$) = 2, 'admin deletes any alias (personal ones too)');
insert into project_aliases (group_project_id, alias, created_by) select id, '팀램프', '00000000-0000-0000-0000-00000000000a' from group_projects where system_key = 'general';
select pg_temp.check(exists (select 1 from project_aliases where alias = '팀램프' and user_id is null), 'admin adds a team alias');

-- master import: baseline
select pg_temp.check(
  (select r ->> 'status' = 'imported' and (r ->> 'is_baseline')::boolean and (r ->> 'added')::int = 2 and (r ->> 'missing')::int = 6
     from (select apply_master_import('m1.xlsx', 'manual', 'hash1',
       '[{"name":"2041--Utility Work Lamps","code":"2041","kind":"project"},
         {"name":"LED Bar Redesign","code":null,"kind":"project"},
         {"name":"00.Timelog--Leave(휴가 및 휴무)","code":null,"kind":"timelog"}]'::jsonb) as r) x),
  'baseline import: 2 added, seeded timelog matched, 6 unseen timelog rows missing');

-- second import: rename by code, new project, one dropped
select pg_temp.check(
  (select r ->> 'status' = 'imported' and not (r ->> 'is_baseline')::boolean and (r ->> 'added')::int = 1
          and (r ->> 'missing')::int = 1 and r -> 'added_names' = '["2071 -- Marine Flood Light"]'::jsonb
     from (select apply_master_import('m2.xlsx', 'manual', 'hash2',
       '[{"name":"2041--Utility Work Lamp Series","code":"2041","kind":"project"},
         {"name":"00.Timelog--Leave(휴가 및 휴무)","code":null,"kind":"timelog"},
         {"name":"2071 -- Marine Flood Light","code":"2071","kind":"project"}]'::jsonb) as r) x),
  'second import: 1 added, 1 missing');
select pg_temp.check((select name from group_projects where code = '2041') = '2041--Utility Work Lamp Series', 'renamed project keeps identity');
select pg_temp.check((select status from group_projects where name = 'LED Bar Redesign') = 'missing', 'dropped project marked missing');
select pg_temp.check(
  (select gp.first_seen_import_id = mi.id from group_projects gp, master_imports mi where gp.code = '2071' and mi.content_hash = 'hash2'),
  'new project linked to the import that introduced it');
select pg_temp.check(
  (select apply_master_import('m2-again.xlsx', 'ingest', 'hash2', '[]'::jsonb) ->> 'status') = 'duplicate',
  'same file twice is a no-op');
select pg_temp.check((select count(*) from group_projects where kind = 'local_section' and status = 'active') = 7, 'local sections untouched by imports');

reset role;
-- service role (no user, role claim service_role) may import, like /api/ingest
select pg_temp.login('');
set role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
select pg_temp.check(
  (select apply_master_import('m3.xlsx', 'ingest', 'hash3', '[{"name":"2041--Utility Work Lamp Series","code":"2041","kind":"project"}]'::jsonb) ->> 'status') = 'imported',
  'service role can import');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── Repeated-task templates (0003) ───────────────────────────────────────────
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into task_templates (user_id, group_project_id, label, description)
  select '00000000-0000-0000-0000-00000000000c', id, '회의', 'INT | Daily_Scrum' from group_projects where system_key = 'meeting';
select pg_temp.check((select count(*) from task_templates) = 1, 'member creates own template');
select pg_temp.expect_error($$insert into task_templates (user_id, description) values ('00000000-0000-0000-0000-00000000000a', 'x')$$, 'member cannot create templates for others');
select pg_temp.expect_error($$insert into task_templates (user_id) values ('00000000-0000-0000-0000-00000000000c')$$, 'empty template rejected');

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from task_templates) = 0, 'templates are private (even from admins)');
select pg_temp.check(pg_temp.affected($$delete from task_templates$$) = 0, 'others cannot delete your templates');

select pg_temp.login('00000000-0000-0000-0000-00000000000d');
insert into task_templates (user_id, description) values ('00000000-0000-0000-0000-00000000000d', 'L2 업무');
select pg_temp.check((select count(*) from task_templates) = 1, 'L2 creates own templates (0009: same rights as L1)');

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$delete from task_templates$$) = 1, 'member deletes own template (not the L2''s)');
reset role;

-- ── Work days & colors (0004) ────────────────────────────────────────────────
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into work_days (user_id, work_date, start_time, end_time) values ('00000000-0000-0000-0000-00000000000c', '2026-11-16', '08:00', '17:00');
select pg_temp.check(pg_temp.affected($$update work_days set end_time = '18:30' where work_date = '2026-11-16'$$) = 1, 'member extends own end time');
select pg_temp.expect_error($$insert into work_days (user_id, work_date, start_time, end_time) values ('00000000-0000-0000-0000-00000000000c', '2026-11-17', '09:00', '08:00')$$, 'end before start rejected');
select pg_temp.expect_error($$insert into work_days (user_id, work_date, start_time, end_time) values ('00000000-0000-0000-0000-00000000000c', '2026-11-17', '9:00', '18:00')$$, 'time must be HH:MM');
select pg_temp.expect_error($$insert into work_days (user_id, work_date, start_time, end_time) values ('00000000-0000-0000-0000-00000000000a', '2026-11-16', '08:00', '17:00')$$, 'member cannot set others'' work hours');
insert into task_templates (user_id, description, color) values ('00000000-0000-0000-0000-00000000000c', '색상 테스트', '#1f4d3a');
select pg_temp.expect_error($$insert into task_templates (user_id, description, color) values ('00000000-0000-0000-0000-00000000000c', 'x', 'red')$$, 'template color must be #RRGGBB');
select pg_temp.check(pg_temp.affected($$update profiles set preferences = '{"palette":["#123456"],"categoryColors":{"nonwork":"#cccccc"}}' where id = '00000000-0000-0000-0000-00000000000c'$$) = 1, 'member saves own color preferences');

select pg_temp.login('00000000-0000-0000-0000-00000000000d');
select pg_temp.check((select count(*) from work_days) = 0, 'L2 does not see others'' work hours (0009)');
select pg_temp.check(pg_temp.affected($$insert into work_days (user_id, work_date, start_time, end_time) values ('00000000-0000-0000-0000-00000000000d', '2026-11-16', '08:00', '17:00')$$) = 1, 'L2 sets own work hours');

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.affected($$update work_days set start_time = '07:30' where user_id = '00000000-0000-0000-0000-00000000000c'$$) = 1, 'admin can fix others'' work hours');
reset role;

-- ── Backgrounds (0005) ───────────────────────────────────────────────────────
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into user_backgrounds (user_id, image_data) values ('00000000-0000-0000-0000-00000000000c', 'data:image/jpeg;base64,AAAA');
select pg_temp.check(pg_temp.affected($$update user_backgrounds set image_data = 'data:image/png;base64,BBBB'$$) = 1, 'member replaces own background');
select pg_temp.expect_error($$update user_backgrounds set image_data = 'http://example.com/x.jpg'$$, 'background must be a data:image URL');
select pg_temp.expect_error($$insert into user_backgrounds (user_id, image_data) values ('00000000-0000-0000-0000-00000000000a', 'data:image/jpeg;base64,AAAA')$$, 'cannot set someone else''s background');
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from user_backgrounds) = 0, 'backgrounds are private (even from admins)');
reset role;

-- ── Manual / hidden projects (0006) ──────────────────────────────────────────
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select add_group_project('9001--Hand Made', '9001', 'project')$$, 'member cannot add a project for everyone (0020: 나만 · 하위 조직 only)');
select pg_temp.expect_error($$select remove_group_project((select id from group_projects where kind = 'timelog' and system_key is null limit 1))$$, 'member cannot remove projects');

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select add_group_project('  9001--Hand   Made ', '9001', 'project');
select pg_temp.check((select manual and not hidden and name = '9001--Hand Made' and first_seen_import_id is null from group_projects where code = '9001'), 'admin adds a manual project (name tidied)');
select pg_temp.expect_error($$select add_group_project('9001 -- hand  made', null, 'project')$$, 'duplicate name (same matching key) refused');
select add_group_project('9002--Unused Draft', '9002', 'project');
select pg_temp.check((select remove_group_project(id) from group_projects where code = '9002') = 'hidden', 'unused manual project is hidden too (0020: deleting always hides, restorable)');
select pg_temp.check((select hidden from group_projects where code = '9002'), 'the deleted manual project is kept, hidden');

insert into time_slots (user_id, work_date, slot_index, group_project_id)
  select '00000000-0000-0000-0000-00000000000a', '2026-11-18', 20, id from group_projects where code = '9001';
select pg_temp.check((select remove_group_project(id) from group_projects where code = '9001') = 'hidden', 'manual project with logs is hidden, not deleted');
select pg_temp.check((select count(*) from time_slots where group_project_id = (select id from group_projects where code = '9001')) = 1, 'logs keep their project after hiding');
select pg_temp.expect_error($$select add_group_project('9001--Hand Made', null, 'project')$$, 'adding a hidden name again is refused (restore instead)');
select pg_temp.check((select remove_group_project(id) from group_projects where system_key = 'leave') = 'hidden', 'admins hide a built-in row too (0026)');
select restore_group_project(id) from group_projects where system_key = 'leave';
select pg_temp.check((select not hidden from group_projects where system_key = 'leave'), '… and restore it');
select pg_temp.check((select remove_group_project(id) from group_projects where code = '2041') = 'hidden', 'master project is hidden, not deleted');

select add_group_project('9003--Later In Master', '9003', 'project');
select add_group_project('9004--Only Manual', '9004', 'project');
select pg_temp.check(
  (select (r ->> 'added')::int = 1 from (select apply_master_import('m4.xlsx', 'manual', 'hash4',
     '[{"name":"2041--Utility Work Lamp Series","code":"2041","kind":"project"},{"name":"9003--Later In Master","code":"9003","kind":"project"},{"name":"3001--Brand New","code":"3001","kind":"project"}]'::jsonb) as r) x),
  're-import adds only the truly new project');
select pg_temp.check((select hidden and status = 'active' from group_projects where code = '2041'), 'hidden master project stays hidden after re-import');
select pg_temp.check((select not manual and first_seen_import_id is null from group_projects where code = '9003'), 'manual project merged into master without NEW');
select pg_temp.check((select status = 'active' and manual from group_projects where code = '9004'), 'manual project not in the master sheet is never marked missing');
select pg_temp.check((select status = 'active' and manual and hidden from group_projects where code = '9001'), 'hidden manual project untouched by import');
select pg_temp.check((select first_seen_import_id is not null and first_seen_import_id = last_seen_import_id from group_projects where code = '3001'), 'brand-new master project is NEW');
select pg_temp.check(pg_temp.affected($$update group_projects set hidden = false where code = '2041'$$) = 1, 'admin restores a hidden project');

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$update group_projects set hidden = false where code = '9001'$$) = 0, 'member cannot restore hidden projects');
reset role;

-- ── Slot details / 업무내용 (0007) ─────────────────────────────────────────────
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$update time_slots set details = '하우징 도면 검토' where user_id = '00000000-0000-0000-0000-00000000000c' and slot_index = 15$$) = 1, 'member writes 업무내용 on own slot');
select pg_temp.check((select details from time_slots where slot_index = 15 and user_id = '00000000-0000-0000-0000-00000000000c' and work_date = '2026-11-16') = '하우징 도면 검토', '업무내용 saved');
select pg_temp.expect_error($$update time_slots set details = repeat('x', 2001) where slot_index = 15$$, '업무내용 is limited to 2000 characters');
select pg_temp.check((select count(*) from time_slots where details <> '' and user_id <> '00000000-0000-0000-0000-00000000000c') = 0, 'details follow the same row rules (only own slots visible)');
reset role;

-- ── Renaming a Section (Projects → Project mapping, 11-23) ────────────────────
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.affected($$update group_projects set name = '금형 Support (사내)' where system_key = 'mold_support'$$) = 1, 'admin renames a Section');
select pg_temp.check((select name_key from group_projects where system_key = 'mold_support') = public.project_name_key('금형 Support (사내)'), 'matching key follows the new name');
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$update group_projects set name = 'x' where system_key = 'mold_support'$$) = 0, 'member cannot rename projects');
reset role;

-- ── Editing No / names, sheet name memory (0008) ──────────────────────────────
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
-- rename a master-sheet row (no code, so only the name can match it)
select pg_temp.check(pg_temp.affected($$update group_projects set name = '00.Timelog--Training (교육)' where name = '00.Timelog--Training & Self Development 교육 및 자기계발'$$) = 1, 'admin renames a master-sheet row');
select pg_temp.check((select sheet_name = '00.Timelog--Training & Self Development 교육 및 자기계발' from group_projects where name = '00.Timelog--Training (교육)'), 'the sheet name is remembered on the first rename');
select pg_temp.check(pg_temp.affected($$update group_projects set name = '00.Timelog--Training (사내 교육)' where name = '00.Timelog--Training (교육)'$$) = 1, 'renamed again');
select pg_temp.check((select sheet_name = '00.Timelog--Training & Self Development 교육 및 자기계발' from group_projects where name = '00.Timelog--Training (사내 교육)'), 'a second rename keeps the original sheet name');
select pg_temp.check(
  (select (r ->> 'added')::int = 0 from (select apply_master_import('m5.xlsx', 'manual', 'hash5',
     '[{"name":"00.Timelog--Training & Self Development 교육 및 자기계발","code":null,"kind":"timelog"},{"name":"2041--Utility Work Lamp Series","code":"2041","kind":"project"}]'::jsonb) as r) x),
  'importing the original sheet finds the renamed row by its sheet name (nothing new)');
select pg_temp.check((select status = 'active' and sheet_name is not null from group_projects where name = '00.Timelog--Training (사내 교육)'), 'the renamed row keeps its app name and stays active');
select pg_temp.check(pg_temp.affected($$update group_projects set name = '2041--Work Lamp Series (renamed)' where code = '2041'$$) = 1, 'admin renames a coded master row');
select apply_master_import('m6.xlsx', 'manual', 'hash6', '[{"name":"2041--Utility Work Lamp Series V2","code":"2041","kind":"project"}]'::jsonb);
select pg_temp.check((select name = '2041--Work Lamp Series (renamed)' and sheet_name = '2041--Utility Work Lamp Series V2' from group_projects where code = '2041'), 'matched by code: app name kept, the sheet''s new spelling remembered');
select pg_temp.check(pg_temp.affected($$update group_projects set name = '2041--utility work lamp series v2' where code = '2041'$$) = 1, 'renamed back to the sheet name');
select pg_temp.check((select sheet_name is null from group_projects where code = '2041'), 'the sheet name is forgotten once the names match again');
select pg_temp.check((select sheet_name is null from group_projects where system_key = 'mold_support'), 'Sections never get a sheet name');
select pg_temp.check(pg_temp.affected($$update group_projects set name = '9004--Only Manual (v2)' where code = '9004'$$) = 1 and (select sheet_name is null from group_projects where code = '9004'), 'hand-added rows never get a sheet name');
-- order (No)
select pg_temp.check(pg_temp.affected($$update group_projects set sort_order = 1 where code = '3001'$$) = 1, 'admin changes the order (No)');
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$update group_projects set sort_order = 99 where code = '3001'$$) = 0, 'member cannot change the order');
select pg_temp.check(pg_temp.affected($$update group_projects set sheet_name = 'x' where code = '3001'$$) = 0, 'member cannot set sheet names');
reset role;

-- ── API privileges (0010) ─────────────────────────────────────────────────────
-- the anonymous role (public key, nobody signed in) gets nothing — before 0010 it could import
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select apply_master_import('x.xlsx', 'manual', 'hash-anon', '[]'::jsonb)$$, 'anon cannot import the master sheet');
select pg_temp.expect_error($$select count(*) from group_projects$$, 'anon cannot read tables');
select pg_temp.expect_error($$select public.is_admin()$$, 'anon cannot call functions');
select set_config('request.jwt.claims', '', false);
reset role;
-- a signed-in member with the claim role authenticated still cannot import
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select set_config('request.jwt.claims', '{"role":"authenticated"}', false);
select pg_temp.expect_error($$select apply_master_import('y.xlsx', 'manual', 'hash-l1', '[]'::jsonb)$$, 'a non-admin cannot import even with no other checks');
select set_config('request.jwt.claims', '', false);
reset role;
select pg_temp.check(not exists (select 1 from master_imports where content_hash in ('hash-anon', 'hash-l1')), 'no import was recorded by anon or L1');

-- ── Deleting a login account (Admin → Users → 삭제, api/admin/user.ts) ───────────
-- the API deletes auth.users; everything of that person must go with it, nothing of anyone else
select pg_temp.check((select count(*) from time_slots where user_id = '00000000-0000-0000-0000-00000000000d') > 0
  and (select count(*) from task_templates where user_id = '00000000-0000-0000-0000-00000000000d') > 0, 'L2 has slots and templates before the delete');
delete from auth.users where id = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check(not exists (select 1 from profiles where id = '00000000-0000-0000-0000-00000000000d'), 'deleting the login account removes the profile');
select pg_temp.check(not exists (select 1 from time_slots where user_id = '00000000-0000-0000-0000-00000000000d')
  and not exists (select 1 from task_templates where user_id = '00000000-0000-0000-0000-00000000000d')
  and not exists (select 1 from project_aliases where user_id = '00000000-0000-0000-0000-00000000000d')
  and not exists (select 1 from leave_requests where user_id = '00000000-0000-0000-0000-00000000000d')
  and not exists (select 1 from work_days where user_id = '00000000-0000-0000-0000-00000000000d'), '… and the person''s slots, templates, personal aliases, leave and work days');
select pg_temp.check(exists (select 1 from time_slots where user_id = '00000000-0000-0000-0000-00000000000c')
  and exists (select 1 from profiles where id = '00000000-0000-0000-0000-00000000000a'), 'other people''s records stay');

-- ── MID / work types (0011) ──────────────────────────────────────────────────
select pg_temp.check((select count(*) from work_types) = 12, 'seed: 12 MID entries');
select pg_temp.check((select string_agg(name, '|' order by sort_order) from work_types where sort_order in (1, 8, 12)) = '개발-신규|지원-8D|일반-이메일 및 일반업무', 'seed: MID names in order');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from work_types) = 12, 'L1 reads the MID list');
select pg_temp.expect_error($$insert into work_types (name) values ('개발-기타')$$, 'L1 cannot add a MID');
select pg_temp.check(pg_temp.affected($$update work_types set name = 'x' where name = '지원-8D'$$) = 0, 'L1 cannot rename a MID');
select pg_temp.expect_error($$select remove_work_type((select id from work_types where name = '지원-8D'))$$, 'L1 cannot remove a MID');
insert into time_slots (user_id, work_date, slot_index, label, work_type_id)
  select '00000000-0000-0000-0000-00000000000c', '2026-11-25', 20, '일반', id from work_types where name = '지원-8D';
select pg_temp.check((select w.name from time_slots s join work_types w on w.id = s.work_type_id where s.user_id = '00000000-0000-0000-0000-00000000000c' and s.work_date = '2026-11-25') = '지원-8D', 'L1 logs a slot with a MID');
insert into task_templates (user_id, description, work_type_id)
  select '00000000-0000-0000-0000-00000000000c', '8D 보고서', id from work_types where name = '지원-8D';
select pg_temp.check((select count(*) from task_templates where description = '8D 보고서' and work_type_id is not null) = 1, 'L1 repeated task carries a MID');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
insert into work_types (name, sort_order) values ('개발-원가절감', 13);
select pg_temp.expect_error($$insert into work_types (name) values (' 개발 - 원가절감 ')$$, 'MID names are unique (same name key)');
select pg_temp.check(remove_work_type((select id from work_types where name = '개발-원가절감')) = 'deleted', 'unused MID is deleted');
select pg_temp.check(remove_work_type((select id from work_types where name = '지원-8D')) = 'hidden', 'used MID is hidden, not deleted');
select pg_temp.check((select work_type_id is not null from time_slots where user_id = '00000000-0000-0000-0000-00000000000c' and work_date = '2026-11-25'), 'slots keep their hidden MID');
select pg_temp.check(pg_temp.affected($$update work_types set hidden = false, color = '#112233' where name = '지원-8D'$$) = 1, 'admin restores and recolors a MID');
select pg_temp.expect_error($$update work_types set color = 'red' where name = '지원-8D'$$, 'MID color must be #RRGGBB');
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from work_types$$, 'anon cannot read the MID list');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── Daily Kanban (0012) ──────────────────────────────────────────────────────
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into kanban_cards (id, user_id, label, description, status) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000c', '품질', '8D 보고', 'doing');
select pg_temp.check((select count(*) from kanban_cards) = 1, 'L1 adds a card to their own board');
select pg_temp.expect_error($$insert into kanban_cards (user_id, label, description) values ('00000000-0000-0000-0000-00000000000c', ' 품질 ', ' 8D 보고 ')$$, 'one card per task (same project text, type and Task)');
insert into kanban_cards (user_id, label, work_type_id, description)
  select '00000000-0000-0000-0000-00000000000c', '품질', id, '8D 보고' from work_types where name = '회의-INT';
select pg_temp.check((select count(*) from kanban_cards) = 2, 'the same Task with another Type is another card');
select pg_temp.expect_error($$insert into kanban_cards (user_id, label, description) values ('00000000-0000-0000-0000-00000000000c', '', '')$$, 'a card needs a project or a Task');
select pg_temp.expect_error($$insert into kanban_cards (user_id, description) values ('00000000-0000-0000-0000-00000000000e', '남의 업무')$$, 'L1 cannot add to another person''s board');
insert into kanban_moves (card_id, user_id, from_status, to_status, reason, note)
  select id, user_id, 'doing', 'wait', 'manual', '긴급 업무로 보류' from kanban_cards where description = '8D 보고' and work_type_id is null;
select pg_temp.check((select count(*) from kanban_moves) = 1, 'L1 records a move of their own card');
select pg_temp.check((select note from kanban_moves) = '긴급 업무로 보류', 'a move by hand keeps the reason written for it (0015)');
select pg_temp.expect_error($$insert into kanban_moves (card_id, user_id, to_status, reason, note) select id, user_id, 'done', 'manual', repeat('가', 501) from kanban_cards limit 1$$, 'a move reason is at most 500 characters');
select pg_temp.expect_error($$insert into kanban_moves (card_id, user_id, to_status, reason) select id, user_id, 'done', 'sideways' from kanban_cards limit 1$$, 'move reason is manual or log');
select pg_temp.check(pg_temp.affected($$update kanban_moves set to_status = 'done'$$) = 0, 'moves cannot be rewritten (history)');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check((select count(*) from kanban_cards) = 0 and (select count(*) from kanban_moves) = 0, 'another L1 sees nothing of that board');
select pg_temp.check(pg_temp.affected($$update kanban_cards set status = 'done'$$) = 0, 'another L1 cannot move those cards');
select pg_temp.expect_error($$insert into kanban_moves (card_id, user_id, to_status) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000e', 'done')$$, 'another L1 cannot log moves on cards that are not theirs');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from kanban_cards) = 2 and (select count(*) from kanban_moves) = 1, 'admin reads every board');
select pg_temp.check(pg_temp.affected($$update kanban_cards set status = 'done'$$) = 0, 'admin does not move other people''s cards');
reset role;
delete from kanban_cards where description = '8D 보고' and work_type_id is null;
select pg_temp.check((select count(*) from kanban_moves) = 0, 'deleting a card removes its moves');
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from kanban_cards$$, 'anon cannot read boards');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── Org chart and reading by level (0013) ───────────────────────────────────
-- c = L1, e = L3 (since "admin changes levels"), f = a new L2. The line becomes c → f → e.
insert into invitations (email, role) values ('lead@example.com', 'l2');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000f', 'lead@example.com');
insert into time_slots (user_id, work_date, slot_index, label) values ('00000000-0000-0000-0000-00000000000f', '2026-11-16', 15, '지원');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$update profiles set manager_id = '00000000-0000-0000-0000-00000000000f' where id = '00000000-0000-0000-0000-00000000000c'$$, 'L1 cannot pick their own manager');
select pg_temp.expect_error($$update profiles set team = '설계팀' where id = '00000000-0000-0000-0000-00000000000c'$$, 'L1 cannot change their team');
select pg_temp.check(not exists (select 1 from time_slots where user_id <> auth.uid()), 'L1 reads only their own time');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.affected($$update profiles set manager_id = '00000000-0000-0000-0000-00000000000f', team = '설계팀' where id = '00000000-0000-0000-0000-00000000000c'$$) = 1, 'admin sets an L1''s manager and team');
select pg_temp.check(pg_temp.affected($$update profiles set manager_id = '00000000-0000-0000-0000-00000000000e', team = '설계팀' where id = '00000000-0000-0000-0000-00000000000f'$$) = 1, 'admin sets an L2''s manager');
select pg_temp.expect_error($$update profiles set manager_id = '00000000-0000-0000-0000-00000000000c' where id = '00000000-0000-0000-0000-00000000000e'$$, 'the reporting line cannot loop');
select pg_temp.expect_error($$update profiles set manager_id = id where id = '00000000-0000-0000-0000-00000000000e'$$, 'nobody reports to themselves');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check(exists (select 1 from time_slots where user_id = '00000000-0000-0000-0000-00000000000c'), 'L2 reads the time of an L1 below them');
select pg_temp.check(exists (select 1 from kanban_cards where user_id = '00000000-0000-0000-0000-00000000000c'), 'L2 reads that L1''s Daily Kanban');
select pg_temp.check(not exists (select 1 from time_slots where user_id = '00000000-0000-0000-0000-00000000000e'), 'L2 does not read their L3 manager''s time');
select pg_temp.check(pg_temp.affected($$update time_slots set label = '남의 기록' where user_id = '00000000-0000-0000-0000-00000000000c'$$) = 0, 'L2 cannot change the L1''s time (reading only)');
select pg_temp.check(pg_temp.affected($$update kanban_cards set status = 'done' where user_id = '00000000-0000-0000-0000-00000000000c'$$) = 0, 'L2 cannot move the L1''s cards');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check(exists (select 1 from time_slots where user_id = '00000000-0000-0000-0000-00000000000f') and exists (select 1 from time_slots where user_id = '00000000-0000-0000-0000-00000000000c'), 'L3 reads the L2 and the L1 below that L2');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(not exists (select 1 from time_slots where user_id = '00000000-0000-0000-0000-00000000000f'), 'L1 does not read their L2''s time without asking');
insert into access_requests (requester_id, owner_id) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from access_requests) = 1, 'L1 asks an L2 to see their time');
select pg_temp.expect_error($$insert into access_requests (requester_id, owner_id) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000f')$$, 'one open request per L2');
select pg_temp.expect_error($$insert into access_requests (requester_id, owner_id) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000e')$$, 'L1 asks only L2s');
select pg_temp.expect_error($$insert into access_requests (requester_id, owner_id, status, expires_at) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a', 'approved', now() + interval '1 day')$$, 'L1 cannot approve their own request');
select pg_temp.check(pg_temp.affected($$update access_requests set status = 'approved', expires_at = now() + interval '7 days'$$) = 0, 'requests change only through the decision');
select pg_temp.expect_error($$select decide_access_request(id, true, 24) from access_requests limit 1$$, 'the requester cannot answer');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check((select count(*) from access_requests) = 0, 'others do not see the request');
select pg_temp.expect_error($$insert into access_requests (requester_id, owner_id) values ('00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000f')$$, 'only L1s ask');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.expect_error($$select decide_access_request(id, true, 5) from access_requests limit 1$$, 'approval is for 1 hour, 1 day or 1 week');
select decide_access_request(id, true, 24) from access_requests;
select pg_temp.check((select status = 'approved' and expires_at > now() + interval '23 hours' and expires_at <= now() + interval '24 hours' from access_requests), 'the L2 approves for a day');
select pg_temp.expect_error($$select decide_access_request(id, false) from access_requests limit 1$$, 'an answered request cannot be answered again');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(exists (select 1 from time_slots where user_id = '00000000-0000-0000-0000-00000000000f'), 'L1 reads the L2''s time once approved');
select pg_temp.check(pg_temp.affected($$update time_slots set label = 'x' where user_id = '00000000-0000-0000-0000-00000000000f'$$) = 0, 'the approval is for reading only');
reset role;
update access_requests set expires_at = now() - interval '1 minute';
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(not exists (select 1 from time_slots where user_id = '00000000-0000-0000-0000-00000000000f'), 'reading ends when the approval runs out');
insert into access_requests (requester_id, owner_id) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000f');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select decide_access_request(id, false) from access_requests where status = 'pending';
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from access_requests where status = 'denied') = 1 and not exists (select 1 from time_slots where user_id = '00000000-0000-0000-0000-00000000000f'), 'a denied request gives nothing');
reset role;
-- an L2 placed above an L3 still reads only people with a lower level
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
update profiles set manager_id = null where id = '00000000-0000-0000-0000-00000000000f';
update profiles set manager_id = '00000000-0000-0000-0000-00000000000f' where id = '00000000-0000-0000-0000-00000000000e';
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check(not exists (select 1 from time_slots where user_id = '00000000-0000-0000-0000-00000000000e'), 'nobody reads someone of their own or a higher level');
reset role;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
update profiles set manager_id = null where id = '00000000-0000-0000-0000-00000000000e';
update profiles set manager_id = '00000000-0000-0000-0000-00000000000e' where id = '00000000-0000-0000-0000-00000000000f';
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from access_requests$$, 'anon cannot read requests');
select pg_temp.expect_error($$select public.visible_user_ids()$$, 'anon cannot ask whose time is visible');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── AI 정리 and correction proposals (0014) ─────────────────────────────────
-- a = admin, c = L1 (→ f), f = L2 (→ e), e = L3. The key is admin-only and read only by the server.
select pg_temp.check((select ai_model = 'claude-haiku-5-5' and ai_daily_limit = 10 from org_settings), 'AI uses the cheapest model, 10 uses a day by default');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select set_ai_key('sk-ant-l1-tries-to-set-a-key-0000')$$, 'L1 cannot set the AI key');
select pg_temp.check(ai_key_hint() is null, 'L1 does not see whether a key is set');
select pg_temp.expect_error($$select get_ai_key()$$, 'L1 cannot read the AI key');
select pg_temp.expect_error($$select * from private.ai_settings$$, 'the key table is not reachable for signed-in users');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select set_ai_key('  sk-ant-api03-test-key-0000000000abcd  ');
select pg_temp.check(ai_key_hint() = '…abcd', 'admin sets the key and sees only its last 4 characters');
select pg_temp.expect_error($$select set_ai_key('short')$$, 'a key that is too short is rejected');
select pg_temp.expect_error($$select get_ai_key()$$, 'admins cannot read the key back either');
reset role;
set role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
select pg_temp.check(get_ai_key() = 'sk-ant-api03-test-key-0000000000abcd', 'the server reads the key (trimmed)');
select pg_temp.check(ai_begin('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', '2026-11-27', 'claude-haiku-5-5', 2) is not null
  and ai_begin('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', '2026-11-27', 'claude-haiku-5-5', 2) is not null, 'two uses within a limit of 2');
select pg_temp.check(ai_begin('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', '2026-11-27', 'claude-haiku-5-5', 2) is null, 'the third use of the day is refused');
update ai_usage set input_tokens = 1200, output_tokens = 300, cost_usd = 0.00027 where user_id = '00000000-0000-0000-0000-00000000000c';
select ai_begin('00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-00000000000c', '2026-11-27', 'claude-haiku-5-5', 2);
select set_config('request.jwt.claims', '', false);
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from ai_usage) = 2 and (select sum(output_tokens) from ai_usage) = 600, 'each person sees their own AI use');
select pg_temp.expect_error($$insert into ai_usage (user_id, work_date, model) values ('00000000-0000-0000-0000-00000000000c', '2026-11-27', 'x')$$, 'only the server records AI use');
select pg_temp.expect_error($$select ai_begin('00000000-0000-0000-0000-00000000000c', null, '2026-11-27', 'x', 99)$$, 'users cannot start a use themselves');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from ai_usage) = 3, 'admin sees everyone''s AI use');
reset role;

-- proposals: f (L2) → c (L1 below) yes; f → e (L3 above) no; c (L1) → anyone no; e (L3) → c yes; admin → e yes
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
insert into correction_proposals (owner_id, author_id, work_date, items, note) values
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000f', '2026-11-16',
   '[{"slots":[15],"before":{"group_project_id":null,"label":"일반","work_type_id":null,"description":""},"after":{"group_project_id":null,"label":"일반","work_type_id":null,"description":"메일 정리"},"reason":"업무 내용"}]', '업무를 적어 주세요');
select pg_temp.check((select count(*) from correction_proposals) = 1, 'L2 proposes a correction to an L1 below them');
select pg_temp.expect_error($$insert into correction_proposals (owner_id, author_id, work_date, items) values ('00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000f', '2026-11-16', '[{"slots":[1]}]')$$, 'L2 cannot propose to their L3');
select pg_temp.expect_error($$insert into correction_proposals (owner_id, author_id, work_date, items) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000e', '2026-11-16', '[{"slots":[1]}]')$$, 'nobody proposes in someone else''s name');
select pg_temp.expect_error($$insert into correction_proposals (owner_id, author_id, work_date, items) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000f', '2026-11-16', '[]')$$, 'a proposal needs at least one change');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$insert into correction_proposals (owner_id, author_id, work_date, items) values ('00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-00000000000c', '2026-11-16', '[{"slots":[1]}]')$$, 'L1 cannot propose');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
insert into correction_proposals (owner_id, author_id, work_date, items, by_ai) values
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000e', '2026-11-16', '[{"slots":[15]},{"slots":[16]}]', true);
select pg_temp.check((select count(*) from correction_proposals) = 1, 'L3 proposes to an L1 two steps below and sees only their own proposal');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
insert into correction_proposals (owner_id, author_id, work_date, items) values ('00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000a', '2026-11-16', '[{"slots":[16]}]');
select pg_temp.check((select count(*) from correction_proposals) = 3, 'admin proposes to anyone and sees every proposal');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from correction_proposals) = 2, 'the person sees the proposals sent to them');
select answer_proposal(id, '{0}') from correction_proposals where author_id = '00000000-0000-0000-0000-00000000000f';
select pg_temp.check((select status = 'answered' and applied = '{0}' and answered_at is not null from correction_proposals where author_id = '00000000-0000-0000-0000-00000000000f'), 'the person answers which rows they applied');
select pg_temp.expect_error($$select answer_proposal(id, '{}') from correction_proposals where author_id = '00000000-0000-0000-0000-00000000000f'$$, 'a proposal is answered once');
select pg_temp.expect_error($$select answer_proposal(id, '{5}') from correction_proposals where author_id = '00000000-0000-0000-0000-00000000000e'$$, 'only items that exist can be applied');
select pg_temp.check(pg_temp.affected($$update correction_proposals set note = 'x'$$) = 0, 'proposals are not edited directly');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.expect_error($$select answer_proposal(id, '{0}') from correction_proposals limit 1$$, 'the author cannot answer for the person');
select pg_temp.check(pg_temp.affected($$delete from correction_proposals$$) = 0, 'an answered proposal cannot be taken back');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check(pg_temp.affected($$delete from correction_proposals$$) = 1, 'the author takes back an open proposal');
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from correction_proposals$$, 'anon cannot read proposals');
select pg_temp.expect_error($$select get_ai_key()$$, 'anon cannot read the AI key');
select pg_temp.expect_error($$select count(*) from ai_usage$$, 'anon cannot read AI use');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0016 project hub: owner (admins choose) and links (anyone adds; adder, owner or admin removes) ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.affected($$update group_projects set owner_id = '00000000-0000-0000-0000-00000000000e' where kind = 'project' and name_key = (select min(name_key) from group_projects where kind = 'project')$$) = 1, 'admin sets a project owner');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$update group_projects set owner_id = '00000000-0000-0000-0000-00000000000c'$$) = 0, 'members cannot set owners');
insert into project_links (project_id, url, title) select id, 'https://example.sharepoint.com/sites/demo/Shared%20Documents/spec', '사양서' from group_projects where owner_id is not null;
select pg_temp.check((select created_by from project_links limit 1) = '00000000-0000-0000-0000-00000000000c', 'a member adds a link (as themselves)');
select pg_temp.expect_error($$insert into project_links (project_id, url) select id, 'javascript:alert(1)' from group_projects limit 1$$, 'links must be web addresses');
select pg_temp.expect_error($$insert into project_links (project_id, url, created_by) select id, 'https://example.com', '00000000-0000-0000-0000-00000000000a' from group_projects limit 1$$, 'links cannot be added in someone else''s name');
insert into project_links (project_id, url, title) select id, 'https://example.sharepoint.com/sites/demo/folder', '폴더' from group_projects where owner_id is not null;
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from project_links) = 2, 'everyone sees the links');
select pg_temp.check(pg_temp.affected($$delete from project_links$$) = 0, 'others cannot remove links');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check(pg_temp.affected($$delete from project_links where title = '폴더'$$) = 1, 'the project owner removes a link');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$delete from project_links$$) = 1, 'the person who added a link removes it');
reset role;

-- ── 0017 PM: Task ID, work requests, Teams address ──
select pg_temp.check((select count(*) from kanban_cards where task_no is null) = 0 and (select count(distinct task_no) from kanban_cards) = (select count(*) from kanban_cards), 'every task row has its own Task ID (existing ones too)');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
insert into kanban_cards (id, user_id, label, description, status) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000e', '고객', '긴급 견적', 'todo');
select pg_temp.check((select task_no from kanban_cards where id = '00000000-0000-0000-0000-0000000000e1') > 0, 'a new task row gets a Task ID');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into work_requests (id, to_id, label, task, reason, priority, due_date, budget_hours) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000e', '고객', '긴급 견적', '고객사 요청', 'urgent', '2026-12-01', 4);
select pg_temp.check((select from_id from work_requests where id = '00000000-0000-0000-0000-0000000000d1') = '00000000-0000-0000-0000-00000000000c', 'anyone sends a request (as themselves)');
select pg_temp.expect_error($$insert into work_requests (from_id, to_id, task) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000e', 'x')$$, 'requests are not sent in someone else''s name');
select pg_temp.expect_error($$insert into work_requests (to_id, task) values ('00000000-0000-0000-0000-00000000000c', 'x')$$, 'a request is not sent to yourself');
select pg_temp.expect_error($$insert into work_requests (to_id, task, status) values ('00000000-0000-0000-0000-00000000000e', 'x', 'done')$$, 'a request starts open');
select pg_temp.expect_error($$select answer_request('00000000-0000-0000-0000-0000000000d1', 'accepted', '', null)$$, 'the sender cannot answer for the person');
select pg_temp.check(pg_temp.affected($$update work_requests set status = 'done'$$) = 0, 'requests are not changed directly');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from work_requests) = 0, 'others do not see the request (unless they may read the person''s time)');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check((select count(*) from work_requests where to_id = auth.uid() and status = 'open') = 1, 'the person sees the request');
select pg_temp.expect_error($$select answer_request('00000000-0000-0000-0000-0000000000d1', 'accepted', '', '00000000-0000-0000-0000-0000000000c1')$$, 'the linked card must be the person''s own');
select pg_temp.expect_error($$select answer_request('00000000-0000-0000-0000-0000000000d1', 'done', '', null)$$, 'answers are accept, schedule or defer');
select answer_request('00000000-0000-0000-0000-0000000000d1', 'accepted', '바로 시작', '00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select status = 'accepted' and answer = '바로 시작' and answered_at is not null and card_id = '00000000-0000-0000-0000-0000000000e1' from work_requests where id = '00000000-0000-0000-0000-0000000000d1'), 'the person accepts and links their task');
select pg_temp.expect_error($$select answer_request('00000000-0000-0000-0000-0000000000d1', 'deferred', '', null)$$, 'an accepted request is not answered again');
select close_request('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check((select status from work_requests where id = '00000000-0000-0000-0000-0000000000d1') = 'done', 'the person marks it done');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select cancel_request('00000000-0000-0000-0000-0000000000d1')$$, 'a done request is not cancelled');
insert into work_requests (id, to_id, task) values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000e', '두 번째');
select cancel_request('00000000-0000-0000-0000-0000000000d2');
select pg_temp.check((select status from work_requests where id = '00000000-0000-0000-0000-0000000000d2') = 'cancelled', 'the sender takes back an open request');
select pg_temp.expect_error($$select set_teams_webhook('https://example.webhook.office.com/workflows/abc')$$, 'members cannot set the Teams address');
select pg_temp.check(teams_webhook_hint() is null, 'members see no Teams hint');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from work_requests) = 2, 'admins see every request');
select set_teams_webhook('https://example.webhook.office.com/workflows/abc123');
select pg_temp.check(teams_webhook_hint() = '…abc123', 'admin sees only the end of the Teams address');
select pg_temp.expect_error($$select get_teams_webhook()$$, 'signed-in users cannot read the Teams address');
select pg_temp.expect_error($$select set_teams_webhook('http://insecure.example.com')$$, 'the Teams address must be https');
reset role;
select pg_temp.login('');
set role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
select pg_temp.check(get_teams_webhook() = 'https://example.webhook.office.com/workflows/abc123', 'the server reads the Teams address');
select set_config('request.jwt.claims', '', false);
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from work_requests$$, 'anon cannot read requests');
select pg_temp.expect_error($$select teams_webhook_hint()$$, 'anon cannot ask for the Teams hint');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0018 team leave (everyone sees type · dates, the note only yourself or admins) and Non-Work items (admins) ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into leave_requests (user_id, leave_type, start_date, end_date, hours_per_day, note) values ('00000000-0000-0000-0000-00000000000c', 'sick', '2026-12-02', '2026-12-03', 8, '병원 진료');
select pg_temp.check((select note from list_team_leave('2026-12-01', '2026-12-31', array['00000000-0000-0000-0000-00000000000c']::uuid[]) where leave_type = 'sick') = '병원 진료', 'you see your own leave note');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from list_team_leave('2026-11-01', '2026-12-31', array['00000000-0000-0000-0000-00000000000c']::uuid[])) = 2, 'anyone sees a teammate''s leave (type and dates)');
select pg_temp.check((select note from list_team_leave('2026-11-01', '2026-12-31', array['00000000-0000-0000-0000-00000000000c']::uuid[]) where leave_type = 'sick') = '병원 진료', '… and its reason (0031: the reason is shown to everyone, the ones written before too)');
select pg_temp.check((select count(*) from list_team_leave('2026-12-10', '2026-12-31', array['00000000-0000-0000-0000-00000000000c']::uuid[])) = 0, 'only leave that touches the dates asked for');
select pg_temp.check((select count(*) from leave_requests where user_id = '00000000-0000-0000-0000-00000000000c') = 0, 'the leave table itself still shows only your own');
select pg_temp.check((select count(*) from nonwork_items) = 3 and (select string_agg(name, ',' order by sort_order) from nonwork_items) = '점심,휴식,퇴근', 'everyone reads the Non-Work list (점심 · 휴식 · 퇴근 to start)');
select pg_temp.expect_error($$insert into nonwork_items (name, sort_order) values ('교육', 4)$$, 'members cannot add Non-Work items');
select pg_temp.check(pg_temp.affected($$delete from nonwork_items$$) = 0, 'members cannot remove Non-Work items');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select note from list_team_leave('2026-12-01', '2026-12-31', array['00000000-0000-0000-0000-00000000000c']::uuid[])) = '병원 진료', 'admins see the note');
insert into nonwork_items (name, sort_order) values ('교육', 4);
select pg_temp.check((select count(*) from nonwork_items) = 4, 'admins add a Non-Work item');
select pg_temp.expect_error($$insert into nonwork_items (name) values ('교육')$$, 'Non-Work names are unique');
select pg_temp.expect_error($$insert into nonwork_items (name) values ('   ')$$, 'a Non-Work name is not blank');
select pg_temp.check(pg_temp.affected($$update nonwork_items set sort_order = 0 where name = '교육'$$) = 1, 'admins reorder Non-Work items');
select pg_temp.check(pg_temp.affected($$delete from nonwork_items where name = '교육'$$) = 1, 'admins remove a Non-Work item');
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from list_team_leave('2026-11-01', '2026-12-31', array['00000000-0000-0000-0000-00000000000c']::uuid[])$$, 'anon cannot read leave');
select pg_temp.expect_error($$select count(*) from nonwork_items$$, 'anon cannot read the Non-Work list');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0019 Task ID = project code + number within the project; renaming a task (Daily Log too, merging) ──
select pg_temp.check((select count(*) from group_projects where id_code is null) = 0, 'every project has an ID code (the ones there already too)');
select pg_temp.check((select id_code from group_projects where system_key = 'general') = 'GEN' and (select id_code from group_projects where system_key = 'meeting') = 'MTG', '일반업무 GEN, 회의 MTG');
select pg_temp.check((select id_code from group_projects where name like '00.Timelog--Training%') = 'TRAI', 'a Timelog row: the first 4 letters after 00.Timelog--');
select pg_temp.check(default_id_code('2041--Utility Work Lamps', 'project', null) = '2041' and default_id_code('Nova Sensor Module', 'project', null) = 'NOVA' and default_id_code('품질 회의', 'project', null) = 'PRJ', 'default codes: the leading number, else the first 4 letters, else PRJ');
select pg_temp.check((select count(*) from kanban_cards where project_no is null) = 0, 'every task row has a number in its project (the ones there already too)');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
insert into group_projects (name, kind) values ('00.Timelog--Training budget', 'timelog');
select pg_temp.check((select id_code from group_projects where name = '00.Timelog--Training budget') = 'TRAI2', 'a new project gets a code not used yet (TRAI taken → TRAI2)');
select pg_temp.check(pg_temp.affected($$update group_projects set id_code = 'TRBG' where name = '00.Timelog--Training budget'$$) = 1, 'admins change a project code');
select pg_temp.expect_error($$update group_projects set id_code = 'GEN' where name = '00.Timelog--Training budget'$$, 'project codes are unique');
select pg_temp.expect_error($$update group_projects set id_code = 'ab' where name = '00.Timelog--Training budget'$$, 'codes are 2–6 capital letters or digits');
select pg_temp.expect_error($$update group_projects set id_code = 'ETC' where name = '00.Timelog--Training budget'$$, 'ETC is kept for unmapped tasks');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$update group_projects set id_code = 'MINE' where system_key = 'general'$$) = 0, 'members cannot change project codes');
insert into kanban_cards (id, user_id, group_project_id, description, status) select '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000c', id, '', 'doing' from group_projects where system_key = 'meeting';
insert into kanban_cards (id, user_id, group_project_id, description, status) select '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000c', id, '발표자료 작성', 'wait' from group_projects where system_key = 'meeting';
select pg_temp.check((select project_no from kanban_cards where id = '00000000-0000-0000-0000-0000000000a2') = (select project_no from kanban_cards where id = '00000000-0000-0000-0000-0000000000a1') + 1, 'the next task row of a project gets the next number');
-- a card made while a row was being written takes over the finished task of the same project (2026-12-01): its Type and Task change, its number stays
insert into kanban_cards (id, user_id, group_project_id, description, status) select '00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-00000000000c', id, '', 'wait' from group_projects where system_key = 'general';
with b as (select project_no p from kanban_cards where id = '00000000-0000-0000-0000-0000000000a3'),
  u as (update kanban_cards set work_type_id = (select id from work_types where name = '회의-INT'), description = '주간 보고 준비' where id = '00000000-0000-0000-0000-0000000000a3' returning project_no p)
select pg_temp.check((select count(*) from u) = 1 and (select p from u) = (select p from b), 'your own card takes another Type and Task of its project and keeps its Task ID number');
delete from kanban_cards where id = '00000000-0000-0000-0000-0000000000a3';
insert into time_slots (user_id, work_date, slot_index, group_project_id, description) select '00000000-0000-0000-0000-00000000000c', '2026-11-27', i, gp.id, '' from group_projects gp, generate_series(20, 22) i where gp.system_key = 'meeting';
insert into time_slots (user_id, work_date, slot_index, group_project_id, description) select '00000000-0000-0000-0000-00000000000c', '2026-11-27', 23, gp.id, '' from group_projects gp where gp.system_key = 'general';
insert into kanban_moves (card_id, user_id, from_status, to_status) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000c', 'wait', 'doing');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
insert into kanban_cards (user_id, group_project_id, description, status) select '00000000-0000-0000-0000-00000000000e', id, '회의록', 'wait' from group_projects where system_key = 'meeting';
select pg_temp.check((select project_no from kanban_cards where user_id = auth.uid() and description = '회의록') >= 3, 'numbers count everyone''s rows of the project (even ones you cannot see: after 2 of someone else''s, mine is 3 or more)');
select pg_temp.expect_error($$select rename_task('00000000-0000-0000-0000-0000000000a1', '남의 것')$$, 'you rename only your own tasks');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select rename_task('00000000-0000-0000-0000-0000000000a1', '   ')$$, 'a task is not renamed to nothing');
select pg_temp.check(rename_task('00000000-0000-0000-0000-0000000000a1', ' 노바 회의 ') = '00000000-0000-0000-0000-0000000000a1', 'renaming (내용 없음) keeps the same task row');
select pg_temp.check((select description from kanban_cards where id = '00000000-0000-0000-0000-0000000000a1') = '노바 회의', '… with the new name');
select pg_temp.check((select count(*) from time_slots where user_id = auth.uid() and work_date = '2026-11-27' and description = '노바 회의') = 3, '… and my Daily Log half hours of that Project · Type · Task too');
select pg_temp.check((select description from time_slots where user_id = auth.uid() and work_date = '2026-11-27' and slot_index = 23) = '', 'another project''s half hour with no Task stays as it was');
select pg_temp.check(rename_task('00000000-0000-0000-0000-0000000000a1', '발표자료 작성') = '00000000-0000-0000-0000-0000000000a2', 'renaming to a task that exists in the same Project · Type merges into it');
select pg_temp.check(not exists (select 1 from kanban_cards where id = '00000000-0000-0000-0000-0000000000a1'), '… the renamed row is gone');
select pg_temp.check((select count(*) from kanban_moves where card_id = '00000000-0000-0000-0000-0000000000a2') >= 1 and (select status from kanban_cards where id = '00000000-0000-0000-0000-0000000000a2') = 'doing', '… its moves go along, and it stays Doing');
select pg_temp.check((select count(*) from time_slots where user_id = auth.uid() and work_date = '2026-11-27' and description = '발표자료 작성') = 3, '… and the Daily Log has the merged name');
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select rename_task('00000000-0000-0000-0000-0000000000a2', 'x')$$, 'anon cannot rename tasks');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0019 직책 (job title): admins write it, everyone reads it ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.affected($$update profiles set job_title = 'PM' where id = '00000000-0000-0000-0000-00000000000c'$$) = 1, 'admins write a job title');
select pg_temp.expect_error($$update profiles set job_title = repeat('가', 61) where id = '00000000-0000-0000-0000-00000000000c'$$, 'a job title is 60 characters at most');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$update profiles set job_title = '팀장' where id = '00000000-0000-0000-0000-00000000000c'$$, 'members cannot change their own job title');
select pg_temp.check((select job_title from profiles where id = '00000000-0000-0000-0000-00000000000c') = 'PM', 'everyone reads the job title');
select pg_temp.check(pg_temp.affected($$update profiles set name = name where id = '00000000-0000-0000-0000-00000000000c'$$) = 1, 'members still edit their own profile otherwise');
reset role;

-- ── 0020 who a project is for (적용범위: 나만 · 하위 조직 · 전체), opening it up, delete = hide (admins, L3) + history ──
-- the line here: e (L3) ← f (L2) ← c (L1); o (…11) is an L2 in another line; a is the admin
insert into invitations (email, role) values ('other@example.com', 'l2');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000011', 'other@example.com');
select pg_temp.check((select role = 'l2' and manager_id is null from profiles where id = '00000000-0000-0000-0000-000000000011'), 'an L2 in another line (for the tests below)');
select pg_temp.check((select bool_and(scope = 'all') from group_projects where created_by is null), 'every project there already is for everyone');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select add_group_project('L1 비공개', null, 'project', 'all')$$, 'an L1 cannot add a project for everyone');
select pg_temp.expect_error($$select add_group_project('L1 비공개', null, 'project', 'team')$$, 'scope is me, below or all');
select add_group_project('  L1   비공개 ', null, 'project', 'me');
select pg_temp.check((select scope = 'me' and scope_owner = auth.uid() and created_by = auth.uid() and manual and not hidden from group_projects where name = 'L1 비공개'), 'an L1 adds a project for themselves (나만, name tidied)');
select pg_temp.check((select id_code is not null from group_projects where name = 'L1 비공개'), '… and it gets an ID code');
select pg_temp.check(pg_temp.affected($$update group_projects set scope = 'all' where name = 'L1 비공개'$$) = 0, 'who a project is for is not changed directly');
select pg_temp.expect_error($$select set_project_scope((select id from group_projects where name = 'L1 비공개'), 'all')$$, 'an L1 cannot open a project to everyone');
select pg_temp.expect_error($$select remove_group_project((select id from group_projects where name = 'L1 비공개'))$$, 'an L1 cannot delete projects, even their own');
insert into time_slots (user_id, work_date, slot_index, group_project_id) select auth.uid(), '2026-11-30', 18, id from group_projects where name = 'L1 비공개';
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check(not exists (select 1 from group_projects where name = 'L1 비공개'), 'someone in another line does not see a 나만 project');
select pg_temp.expect_error($$select add_group_project('L1 비공개', null, 'project', 'me')$$, 'the same name is refused even when you cannot see it (다른 조직)');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check(exists (select 1 from group_projects where name = 'L1 비공개'), 'the person above reads it (their organisation''s, e.g. to read its logs)');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select request_project_share(id) from group_projects where name = 'L1 비공개';
select pg_temp.check((select approver_id from project_share_requests where status = 'pending') = '00000000-0000-0000-0000-00000000000f', 'asking to open it goes to the person directly above');
select pg_temp.expect_error($$select request_project_share((select id from group_projects where name = 'L1 비공개'))$$, 'one open request per project');
select pg_temp.expect_error($$select decide_project_share((select id from project_share_requests where status = 'pending'), true)$$, 'the requester cannot answer it');
select pg_temp.expect_error($$insert into project_share_requests (group_project_id, requested_by) select id, auth.uid() from group_projects where name = 'L1 비공개'$$, 'requests are not written directly');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check((select count(*) from project_share_requests) = 0, 'others do not see the request');
select pg_temp.expect_error($$select decide_project_share((select id from project_share_requests where requested_by = '00000000-0000-0000-0000-00000000000c' limit 1), true)$$, 'others cannot answer it');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from project_share_requests where status = 'pending') = 1, 'the person asked sees it');
select pg_temp.expect_error($$select decide_project_share((select id from project_share_requests where status = 'pending'), true, true)$$, 'an L2 cannot open it to everyone');
select decide_project_share((select id from project_share_requests where status = 'pending'), true);
select pg_temp.check((select scope = 'below' and scope_owner = '00000000-0000-0000-0000-00000000000f' from group_projects where name = 'L1 비공개'), 'approved: it is for the L2 and everyone below them now');
select pg_temp.check((select status = 'approved' and result_scope = 'below' and decided_by = auth.uid() from project_share_requests where group_project_id = (select id from group_projects where name = 'L1 비공개')), '… and the request says so');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(exists (select 1 from group_projects where name = 'L1 비공개'), 'the L1 still uses it');
select pg_temp.expect_error($$select request_project_share((select id from group_projects where name = 'L1 비공개'))$$, 'the next step up is asked by its owner now (the L2)');
select rename_group_project(id, ' L1  프로젝트 ') from group_projects where name = 'L1 비공개';
select pg_temp.check(exists (select 1 from group_projects where name = 'L1 프로젝트'), 'its creator still renames it');
select set_project_id_code(id, 'l1pj') from group_projects where name = 'L1 프로젝트';
select pg_temp.check((select id_code from group_projects where name = 'L1 프로젝트') = 'L1PJ', '… and changes its ID code');
select pg_temp.expect_error($$select rename_group_project((select id from group_projects where system_key = 'general'), '내 일반')$$, 'nobody but admins renames a project for everyone');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select request_project_share(id) from group_projects where name = 'L1 프로젝트';
select pg_temp.check((select approver_id from project_share_requests where status = 'pending') = '00000000-0000-0000-0000-00000000000e', 'the L2 asks the L3 above');
select pg_temp.expect_error($$select remove_group_project((select id from group_projects where name = 'L1 프로젝트'))$$, 'an L2 cannot delete projects');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_error($$select request_project_share((select id from group_projects where name = 'L1 프로젝트'))$$, 'L3s do not ask, they open it themselves');
select decide_project_share((select id from project_share_requests where status = 'pending'), true, true);
select pg_temp.check((select scope = 'all' and scope_owner is null from group_projects where name = 'L1 프로젝트'), 'an L3 opens it to everyone');
select pg_temp.expect_error($$select remove_group_project((select id from group_projects where name = 'L1 프로젝트'))$$, 'an L3 cannot delete a project for everyone (admins only)');
select add_group_project('설계 공통', null, 'project', 'below');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check(exists (select 1 from group_projects where name = 'L1 프로젝트'), 'a project for everyone reaches another line too');
select pg_temp.check(not exists (select 1 from group_projects where name = '설계 공통'), 'an L3''s 하위 조직 project does not reach another line');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(exists (select 1 from group_projects where name = '설계 공통'), '… but reaches the L1 two steps below');
select pg_temp.expect_error($$select set_project_scope((select id from group_projects where name = '설계 공통'), 'me')$$, 'someone below the owner cannot change who uses it');
select add_group_project('L1 두 번째', null, 'project', 'me');
insert into time_slots (user_id, work_date, slot_index, group_project_id) select auth.uid(), '2026-11-30', 19, id from group_projects where name = 'L1 두 번째';
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select set_project_scope(id, 'below') from group_projects where name = 'L1 두 번째';
select pg_temp.check((select scope = 'below' and scope_owner = '00000000-0000-0000-0000-00000000000e' from group_projects where name = 'L1 두 번째'), 'the person above opens a project of their organisation downwards (하위 조직, theirs now)');
select set_project_scope(id, 'me') from group_projects where name = 'L1 두 번째';
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(exists (select 1 from group_projects where name = 'L1 두 번째'), 'a project you made or logged time on stays readable when it is narrowed');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check(remove_group_project(id) = 'hidden', 'an L3 deletes (hides) a project of their organisation') from group_projects where name = '설계 공통';
select pg_temp.check((select count(*) from project_deletions where name = '설계 공통' and deleted_by = auth.uid() and restored_at is null and scope = 'below') = 1, 'the deletion is recorded (who, when, which, for whom)');
select restore_group_project(id) from group_projects where name = '설계 공통';
select pg_temp.check((select not hidden from group_projects where name = '설계 공통'), 'an L3 restores it');
select pg_temp.check((select restored_by = auth.uid() and restored_at is not null from project_deletions where name = '설계 공통'), '… and the restore is recorded too');
select pg_temp.check(remove_group_project(id) = 'hidden', 'deleting it again') from group_projects where name = '설계 공통';
select pg_temp.check((select count(*) from project_deletions where name = '설계 공통') = 2, '… is a second entry in the history');
select pg_temp.expect_error($$delete from project_deletions$$, 'the history is not deleted');
select pg_temp.expect_error($$update project_deletions set deleted_by = null$$, 'the history is not changed');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check((select count(*) from project_deletions) = 0, 'L1 / L2 do not see the deletion history');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(remove_group_project(id) = 'hidden', 'admins delete a project for everyone') from group_projects where name = 'L1 프로젝트';
select pg_temp.check((select count(*) from project_deletions where name in ('설계 공통', 'L1 프로젝트', '9002--Unused Draft')) = 4, 'admins see all of the history (earlier deletions too)');
select pg_temp.check(pg_temp.affected($$update group_projects set hidden = false where name = 'L1 프로젝트'$$) = 1, 'an admin restoring directly …');
select pg_temp.check((select restored_by = auth.uid() from project_deletions where name = 'L1 프로젝트'), '… is recorded as well');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check(not exists (select 1 from project_deletions where name = 'L1 프로젝트') and exists (select 1 from project_deletions where name = '설계 공통'), 'an L3 sees the deletions in their organisation, not those of projects for everyone');
reset role;
-- a 나만 project the master sheet takes over becomes everyone's
update group_projects set manual = false where name = 'L1 두 번째';
select pg_temp.check((select scope = 'all' and scope_owner is null from group_projects where name = 'L1 두 번째'), 'a project merged into the master sheet is for everyone');
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from project_deletions$$, 'anon cannot read the deletion history');
select pg_temp.expect_error($$select request_project_share(gen_random_uuid())$$, 'anon cannot ask to open a project');
select pg_temp.expect_error($$select add_group_project('익명', null, 'project', 'me')$$, 'anon cannot add projects');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0021 Home 퀵링크: my own links and team links (same Org Chart team), dated memos ──
-- c (L1) and f (L2) are in 설계팀; o (…11) gets 시험팀; e (L3) has no team; a is the admin
update profiles set team = '시험팀' where id = '00000000-0000-0000-0000-000000000011';
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into quick_links (id, title, description, url) values ('00000000-0000-0000-0000-0000000000b1', '내 메일', '', 'https://mail.example.com');
insert into quick_links (id, team, title, description, url) values ('00000000-0000-0000-0000-0000000000b2', '설계팀', 'Atlas Sharepoint', '프로젝트 전체 폴더', 'https://example.sharepoint.com/sites/demo');
select pg_temp.check((select user_id = auth.uid() and team is null from quick_links where id = '00000000-0000-0000-0000-0000000000b1'), 'anyone adds a link of their own (as themselves)');
select pg_temp.expect_error($$insert into quick_links (team, title, url) values ('시험팀', 'x', 'https://x.example.com')$$, 'a team link only for your own team');
select pg_temp.expect_error($$insert into quick_links (title, url) values ('x', 'javascript:alert(1)')$$, 'links are web addresses');
select pg_temp.expect_error($$insert into quick_links (title, url) values ('   ', 'https://x.example.com')$$, 'a link has a name');
select pg_temp.expect_error($$insert into quick_links (user_id, title, url) values ('00000000-0000-0000-0000-00000000000f', 'x', 'https://x.example.com')$$, 'links are not added in someone else''s name');
select pg_temp.check(pg_temp.affected($$update quick_links set title = 'Atlas SharePoint', team = '시험팀', user_id = '00000000-0000-0000-0000-00000000000f' where id = '00000000-0000-0000-0000-0000000000b2'$$) = 1, 'the maker edits their link');
select pg_temp.check((select title = 'Atlas SharePoint' and team = '설계팀' and user_id = auth.uid() and updated_at >= created_at from quick_links where id = '00000000-0000-0000-0000-0000000000b2'), '… but who made it and which team stay');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from quick_links) = 1 and exists (select 1 from quick_links where id = '00000000-0000-0000-0000-0000000000b2'), 'a teammate sees the team link, not someone''s own links');
select pg_temp.check(pg_temp.affected($$update quick_links set title = 'x' where id = '00000000-0000-0000-0000-0000000000b2'$$) = 0, 'a teammate does not change someone else''s team link');
select pg_temp.check(pg_temp.affected($$delete from quick_links where id = '00000000-0000-0000-0000-0000000000b2'$$) = 0, '… nor delete it');
insert into quick_link_notes (id, link_id, body) values ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000b2', '폴더 구조 바뀜 (설계 → 개발)');
select pg_temp.check((select user_id = auth.uid() from quick_link_notes where id = '00000000-0000-0000-0000-0000000000b3'), 'anyone who sees a link adds a dated memo to its history');
select pg_temp.expect_error($$insert into quick_link_notes (link_id, body) values ('00000000-0000-0000-0000-0000000000b1', '남의 것')$$, 'no memos on a link you cannot see');
select pg_temp.expect_error($$insert into quick_link_notes (link_id, body, user_id) values ('00000000-0000-0000-0000-0000000000b2', 'x', '00000000-0000-0000-0000-00000000000c')$$, 'memos are not written in someone else''s name');
select pg_temp.expect_error($$update quick_link_notes set body = 'x'$$, 'memos are not edited (only added and removed)');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check((select count(*) from quick_links) = 0 and (select count(*) from quick_link_notes) = 0, 'another team sees neither the link nor its memos');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_error($$insert into quick_links (team, title, url) values ('설계팀', 'x', 'https://x.example.com')$$, 'without a team in the Org Chart there are no team links');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(exists (select 1 from quick_links where id = '00000000-0000-0000-0000-0000000000b2') and not exists (select 1 from quick_links where id = '00000000-0000-0000-0000-0000000000b1'), 'admins see team links, never someone''s own links');
select pg_temp.check(pg_temp.affected($$update quick_links set description = '관리자 수정' where id = '00000000-0000-0000-0000-0000000000b2'$$) = 1, 'admins change a team link');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$delete from quick_link_notes where id = '00000000-0000-0000-0000-0000000000b3'$$) = 1, 'the link''s maker removes a memo on it');
select pg_temp.check(pg_temp.affected($$delete from quick_links where id = '00000000-0000-0000-0000-0000000000b2'$$) = 1, 'the maker deletes their team link');
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from quick_links$$, 'anon cannot read links');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0022 server push: each browser's subscription (own only), server-only settings ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select save_push_subscription('https://push.example.com/send/abc', 'p256dh-key', 'auth-key', 'Edge');
select pg_temp.check((select count(*) from push_subscriptions where user_id = auth.uid() and endpoint = 'https://push.example.com/send/abc') = 1, 'a signed-in browser saves its push subscription (for me)');
select save_push_subscription('https://push.example.com/send/abc', 'p256dh-new', 'auth-new', 'Edge');
select pg_temp.check((select count(*) from push_subscriptions) = 1 and (select p256dh from push_subscriptions) = 'p256dh-new', 'saving again updates the same browser');
select pg_temp.expect_error($$select save_push_subscription('http://insecure.example.com/x', 'a', 'b', '')$$, 'push addresses are https');
select pg_temp.expect_error($$insert into push_subscriptions (endpoint, p256dh, auth) values ('https://push.example.com/send/x', 'a', 'b')$$, 'subscriptions are not written directly');
select pg_temp.expect_error($$select get_push_setting('cron_secret')$$, 'signed-in users cannot read the push settings');
select pg_temp.expect_error($$select count(*) from private.push_settings$$, '… nor the private table');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from push_subscriptions) = 0, 'others do not see my subscription');
select delete_push_subscription('https://push.example.com/send/abc');
reset role;
select pg_temp.check((select count(*) from push_subscriptions) = 1, '… nor delete it');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select save_push_subscription('https://push.example.com/send/abc', 'p256dh-f', 'auth-f', 'Edge');
select pg_temp.check((select count(*) from push_subscriptions where user_id = auth.uid()) = 1, 'a browser someone else used (shared PC) becomes mine when I sign in');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from push_subscriptions) = 0, '… and the one before no longer gets it');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select delete_push_subscription('https://push.example.com/send/abc');
select pg_temp.check((select count(*) from push_subscriptions) = 0, 'signing out forgets this browser');
reset role;
select pg_temp.login('');
set role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
select pg_temp.check(char_length(get_push_setting('cron_secret')) = 64 and get_push_setting('remind_url') like 'https://%/api/push?action=remind', 'the server reads the schedule''s secret (made in the migration) and address');
select pg_temp.check(init_push_setting('vapid_public', 'first') = 'first' and init_push_setting('vapid_public', 'second') = 'first', 'push keys: the first one made stays');
select set_config('request.jwt.claims', '', false);
reset role;
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select save_push_subscription('https://push.example.com/send/z', 'a', 'b', '')$$, 'anon cannot save a subscription');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0024 L3s edit every project like admins (name, ID code, No); deleting stays 0020's ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select rename_group_project(id, '일반업무 (공통)') from group_projects where system_key = 'general';
select pg_temp.check((select name from group_projects where system_key = 'general') = '일반업무 (공통)', 'an L3 renames a project for everyone');
select set_project_id_code(id, 'gen2') from group_projects where system_key = 'general';
select pg_temp.check((select id_code from group_projects where system_key = 'general') = 'GEN2', '… and changes its ID code');
select reorder_group_projects(jsonb_build_array(jsonb_build_object('id', id, 'sort_order', 99))) from group_projects where system_key = 'general';
select pg_temp.check((select sort_order from group_projects where system_key = 'general') = 99, '… and its No (order)');
select pg_temp.expect_error($$select remove_group_project((select id from group_projects where system_key is null and scope = 'all' and not hidden limit 1))$$, 'an L3 still does not delete a project for everyone');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.expect_error($$select rename_group_project((select id from group_projects where system_key = 'general'), 'x')$$, 'an L2 does not rename a project for everyone');
select pg_temp.expect_error($$select reorder_group_projects(jsonb_build_array(jsonb_build_object('id', (select id from group_projects where system_key = 'general'), 'sort_order', 1)))$$, 'an L2 does not change the No');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select reorder_group_projects(jsonb_build_array(jsonb_build_object('id', id, 'sort_order', 1))) from group_projects where system_key = 'general';
select pg_temp.check((select sort_order from group_projects where system_key = 'general') = 1, 'admins change the No through the same function');
reset role;

-- ── 0025 다른 카드와 합치기: my card of one Type shown as my card of another Type of the same project ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into kanban_cards (id, user_id, group_project_id, work_type_id, description, status)
  select '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000c', p.id, w.id, '센서 보드 개발', 'wait'
  from group_projects p, work_types w where p.system_key = 'general' and w.name = '개발-신규';
insert into kanban_cards (id, user_id, group_project_id, work_type_id, description, status)
  select '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000c', p.id, w.id, '센서 보드 개발', 'doing'
  from group_projects p, work_types w where p.system_key = 'general' and w.name = '지원-생산';
insert into kanban_cards (id, user_id, group_project_id, work_type_id, description, status)
  select '00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-00000000000c', p.id, w.id, '다른 일', 'wait'
  from group_projects p, work_types w where p.system_key = 'meeting' and w.name = '개발-신규';
select merge_kanban_cards('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d1');
select pg_temp.check((select count(*) from kanban_merges where undone_at is null and from_type = (select id from work_types where name = '지원-생산') and to_type = (select id from work_types where name = '개발-신규')) = 1,
  'L1 merges their 지원-생산 card into the 개발-신규 card of the same project (kept as a record)');
select pg_temp.check((select count(*) from kanban_cards where id in ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2')) = 2, '… both card rows stay (the project history keeps the card of each Type)');
select pg_temp.expect_error($$select merge_kanban_cards('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d1')$$, 'a card is merged once at a time');
select pg_temp.expect_error($$select merge_kanban_cards('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d3')$$, 'only cards of the same project are merged');
select pg_temp.expect_error($$select merge_kanban_cards('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1')$$, 'a card is not merged into itself');
select pg_temp.expect_error($$insert into kanban_merges (user_id, label) values ('00000000-0000-0000-0000-00000000000c', 'x')$$, 'merges are written only through the function');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from kanban_merges where user_id = '00000000-0000-0000-0000-00000000000c') = 1, 'the L2 above sees the merge (like the cards)');
select pg_temp.expect_error($$select merge_kanban_cards('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2')$$, 'nobody merges another person''s cards');
select pg_temp.expect_error($$select undo_kanban_merge((select id from kanban_merges where user_id = '00000000-0000-0000-0000-00000000000c' limit 1))$$, 'nobody undoes another person''s merge');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from kanban_merges) >= 1, 'admins see merges');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select undo_kanban_merge(id) from kanban_merges where user_id = '00000000-0000-0000-0000-00000000000c' and undone_at is null;
select pg_temp.check((select count(*) from kanban_merges where undone_at is not null) = 1 and (select count(*) from kanban_merges where undone_at is null) = 0, 'undoing keeps the record (with when it was undone)');
select merge_kanban_cards('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2');
select pg_temp.check((select count(*) from kanban_merges) = 2, '… and the cards can be merged again (the other way)');
reset role;
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from kanban_merges$$, 'anon cannot read merges');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0026 admins delete built-in rows too; an L3 never does, even one in their organisation ──
update group_projects set scope = 'below', scope_owner = '00000000-0000-0000-0000-00000000000e' where system_key = 'pnc';
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_error($$select remove_group_project((select id from group_projects where system_key = 'pnc'))$$, 'an L3 does not delete a built-in row, even one of their organisation');
reset role;
update group_projects set scope = 'all', scope_owner = null where system_key = 'pnc';
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select remove_group_project(id) from group_projects where system_key = 'pnc') = 'hidden', 'an admin deletes (hides) it');
select pg_temp.check((select count(*) from project_deletions where group_project_id = (select id from group_projects where system_key = 'pnc')) = 1, '… and the deletion history keeps it');
select restore_group_project(id) from group_projects where system_key = 'pnc';
reset role;

-- ── 0027 게시판: everyone writes; author or admin edits and deletes; admins and L3s pin; comments; reads ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into board_posts (id, title, body, body_text, tags) values ('00000000-0000-0000-0000-0000000000b1', '이번 주 공지', '{"type":"doc"}', '내용', array['공지사항']);
select pg_temp.check((select count(*) from board_posts) = 1, 'an L1 writes a post');
select pg_temp.expect_error($$insert into board_posts (title, tags, pinned) values ('고정 시도', array['일반'], true)$$, 'nobody pins while writing');
select pg_temp.expect_error($$insert into board_posts (title, tags) values ('없는 태그', array['자유'])$$, 'only the board''s tags');
select pg_temp.expect_error($$insert into board_posts (title, tags) values ('   ', array['일반'])$$, 'a post needs a title');
select pg_temp.expect_error($$insert into board_posts (author_id, title) values ('00000000-0000-0000-0000-00000000000e', '남의 이름으로')$$, 'nobody writes as someone else');
update board_posts set title = '이번 주 공지 (수정)', pinned = true, author_id = '00000000-0000-0000-0000-00000000000e' where id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.check((select title = '이번 주 공지 (수정)' and not pinned and author_id = '00000000-0000-0000-0000-00000000000c' and updated_at >= created_at from board_posts), 'the author edits; author and pin stay');
select pg_temp.expect_error($$select set_board_pin('00000000-0000-0000-0000-0000000000b1', true)$$, 'an L1 does not pin');
insert into board_reads (post_id) values ('00000000-0000-0000-0000-0000000000b1');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from board_posts) = 1 and (select count(*) from board_reads) = 0, 'everyone reads posts; reads are each person''s own');
select pg_temp.check(pg_temp.affected($$update board_posts set title = 'x'$$) = 0 and pg_temp.affected($$delete from board_posts$$) = 0, 'others neither edit nor delete it');
insert into board_comments (id, post_id, body) values ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b1', '확인했습니다');
select pg_temp.expect_error($$insert into board_comments (post_id, body) values ('00000000-0000-0000-0000-0000000000b1', '  ')$$, 'a comment needs text');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select set_board_pin('00000000-0000-0000-0000-0000000000b1', true);
select pg_temp.check((select pinned from board_posts), 'an L3 pins a post');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
update board_posts set body_text = '내용 고침' where id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.check((select pinned from board_posts), 'an edit by the author keeps the pin');
select pg_temp.check(pg_temp.affected($$delete from board_comments where id = '00000000-0000-0000-0000-0000000000b2'$$) = 0, 'the post''s author does not delete someone else''s comment');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.affected($$delete from board_comments where id = '00000000-0000-0000-0000-0000000000b2'$$) = 1, 'an admin deletes any comment');
select pg_temp.check(pg_temp.affected($$update board_posts set title = '관리자 수정' where id = '00000000-0000-0000-0000-0000000000b1'$$) = 1, 'an admin edits any post');
select pg_temp.check(pg_temp.affected($$delete from board_posts where id = '00000000-0000-0000-0000-0000000000b1'$$) = 1, '… and deletes it (its reads go with it)');
reset role;
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from board_posts$$, 'anon cannot read the board');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0029 새로운 소식 (팀공지 · 업무) and 내 링크 → 팀 링크 ──
-- c (L1) and f (L2) are in 설계팀; o (…11) in 시험팀; e (L3) has no team. b1 is c's own link (내 메일).
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select share_quick_link('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select team = '설계팀' from quick_links where id = '00000000-0000-0000-0000-0000000000b1'), 'the maker turns their own link into a team link (of their team)');
select pg_temp.check(exists (select 1 from quick_link_notes where link_id = '00000000-0000-0000-0000-0000000000b1' and body = '팀 링크로 전환' and user_id = auth.uid()), '… and the link''s history says so');
select pg_temp.expect_error($$select share_quick_link('00000000-0000-0000-0000-0000000000b1')$$, 'a team link is not turned again');
select pg_temp.check(pg_temp.affected($$update quick_links set team = null where id = '00000000-0000-0000-0000-0000000000b1'$$) = 1 and (select team = '설계팀' from quick_links where id = '00000000-0000-0000-0000-0000000000b1'), 'an edit does not change the team (only share_quick_link does, mine → team)');
insert into quick_links (id, team, title, url) values ('00000000-0000-0000-0000-0000000000f1', '설계팀', '시험 장비 예약', 'https://booking.example.com');
insert into board_posts (id, title, tags) values ('00000000-0000-0000-0000-0000000000f2', '12월 정기 점검 안내', array['공지사항']);
insert into board_posts (id, title, tags) values ('00000000-0000-0000-0000-0000000000f3', '점심 메뉴', array['일반']);
-- a new card (its first move), then the card moved to Done; another task of the same Project · Type moved to Done right
-- after (its own news since 0041), then the first card moved to Done again within 2 minutes (no second news)
insert into kanban_cards (id, user_id, label, description, status) values ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-00000000000c', '품질', '', 'doing');
insert into kanban_moves (card_id, user_id, from_status, to_status, reason) values ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-00000000000c', null, 'doing', 'log');
update kanban_cards set description = '시험 보고서' where id = '00000000-0000-0000-0000-0000000000f4';
insert into kanban_cards (id, user_id, label, description, status) values ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-00000000000c', '품질', '시험 성적서', 'doing');
insert into kanban_moves (card_id, user_id, from_status, to_status, reason) values ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-00000000000c', 'doing', 'done', 'manual');
insert into kanban_moves (card_id, user_id, from_status, to_status, reason) values ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-00000000000c', 'doing', 'done', 'manual');
insert into kanban_moves (card_id, user_id, from_status, to_status, reason) values ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-00000000000c', 'done', 'doing', 'manual');
insert into kanban_moves (card_id, user_id, from_status, to_status, reason) values ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-00000000000c', 'doing', 'done', 'manual');
insert into work_requests (id, to_id, task) values ('00000000-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-00000000000f', '시험 지원');
select pg_temp.check((select string_agg(kind, ',' order by kind) from team_news where tab = 'team') = 'link,notice,shared', '팀공지: a team link turned, a team link added, a 공지사항 post (not other posts)');
select pg_temp.check((select string_agg(kind, ',' order by kind) from team_news where tab = 'work' and ref_id in ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000f6')) = 'done,done,request,start', '업무: a new task, Done for each task, a request sent');
select pg_temp.check((select string_agg(title, ',' order by title) from team_news where kind = 'done') = '시험 보고서,시험 성적서', '… Done: one news per task (Project · Type · Task, 0041), the same task moved again within 2 minutes adds none');
select pg_temp.check((select title = '시험 보고서' and detail = '품질' from team_news where kind = 'start'), 'a new task''s news follows the card''s name (a card taking over a row being written)');
select pg_temp.check((select bool_and(team = '설계팀' and actor_id = auth.uid()) from team_news where kind = 'done'), 'work news is for the team of the person who did it');
select pg_temp.check((select team is null from team_news where kind = 'notice'), 'a 공지사항 post is news for everyone');
select pg_temp.expect_error($$insert into team_news (tab, kind, title) values ('team', 'notice', '가짜')$$, 'nobody writes news by hand (only the triggers)');
select pg_temp.expect_error($$update team_news set title = 'x'$$, 'news is not changed by hand');
select pg_temp.expect_error($$delete from team_news$$, '… nor removed by hand');
insert into team_news_reads (news_id) select id from team_news where kind = 'notice';
select pg_temp.check((select count(*) from team_news_reads) = 1, 'each person marks what they have read');
select pg_temp.expect_error($$insert into team_news_reads (user_id, news_id) select '00000000-0000-0000-0000-00000000000f', id from team_news limit 1$$, 'nobody marks news read for someone else');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select answer_request('00000000-0000-0000-0000-0000000000f6', 'accepted', '', null);
select pg_temp.check((select count(*) from team_news where ref_id in ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000f6')) = 7, 'a teammate sees all of the team''s news (and the post for everyone)');
select pg_temp.check((select detail like '수락%' from team_news where kind = 'answer'), 'accepting a request is work news too');
select pg_temp.check((select count(*) from team_news_reads) = 0, 'someone else''s reads are not seen');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check((select string_agg(kind, ',') from team_news) = 'notice', 'another team sees only the news for everyone');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check((select string_agg(kind, ',') from team_news) = 'notice', 'without a team: only the news for everyone');
select pg_temp.expect_error($$select share_quick_link(gen_random_uuid())$$, 'without a team in the Org Chart nothing becomes a team link');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
delete from kanban_cards where id = '00000000-0000-0000-0000-0000000000f4';
select pg_temp.check(not exists (select 1 from team_news where card_id = '00000000-0000-0000-0000-0000000000f4'), 'a removed card takes its news with it');
delete from board_posts where id = '00000000-0000-0000-0000-0000000000f2';
delete from quick_links where id = '00000000-0000-0000-0000-0000000000f1';
select pg_temp.check(not exists (select 1 from team_news where kind in ('notice', 'link')), 'a removed post or link takes its news with it');
reset role;
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from team_news$$, 'anon cannot read news');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0030 카드 삭제: the owner deletes (deleted_at) and brings back; the card's news goes with it ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into kanban_cards (id, user_id, label, description, status) values ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-00000000000c', '품질', '잘못 누른 카드', 'wait');
insert into kanban_moves (card_id, user_id, from_status, to_status, reason) values ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-00000000000c', null, 'wait', 'log');
select pg_temp.check(exists (select 1 from team_news where card_id = '00000000-0000-0000-0000-0000000000f7'), 'a new card has its 새 업무 news');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check(pg_temp.affected($$update kanban_cards set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000f7'$$) = 0, 'someone else (even the L2 above) does not delete my card');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$update kanban_cards set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000f7'$$) = 1, 'the owner deletes their card (it stays, marked deleted)');
select pg_temp.check((select deleted_at is not null from kanban_cards where id = '00000000-0000-0000-0000-0000000000f7') and not exists (select 1 from team_news where card_id = '00000000-0000-0000-0000-0000000000f7'), '… and its news goes away');
select pg_temp.check(pg_temp.affected($$update kanban_cards set deleted_at = null where id = '00000000-0000-0000-0000-0000000000f7'$$) = 1, 'the owner brings it back');
select pg_temp.check((select deleted_at is null from kanban_cards where id = '00000000-0000-0000-0000-0000000000f7'), '… and it is a live card again');
delete from kanban_cards where id = '00000000-0000-0000-0000-0000000000f7';
reset role;

-- ── 0031 휴가: Parental leave · Gemba walk; the reason for everyone ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into leave_requests (user_id, leave_type, start_date, end_date, hours_per_day, note) values
  ('00000000-0000-0000-0000-00000000000c', 'parental', '2027-01-04', '2027-01-29', 8, '육아휴직'),
  ('00000000-0000-0000-0000-00000000000c', 'gemba_walk', '2027-02-01', '2027-02-01', 4, '라인 점검');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check((select string_agg(leave_type::text || ':' || note, ',' order by start_date) from list_team_leave('2027-01-01', '2027-02-28', array['00000000-0000-0000-0000-00000000000c']::uuid[])) = 'parental:육아휴직,gemba_walk:라인 점검', 'Parental leave and Gemba walk are leave kinds; someone of another team sees them with their reason');
reset role;

-- ── 0032 팀원 일정 대신 넣기: same Org Chart team, any level, at once; who put it in is kept; 새로운 소식 ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
-- an L1 puts one in for the L2 above, same team (설계팀)
select pg_temp.check(pg_temp.affected($$insert into leave_requests (user_id, leave_type, start_date, end_date, hours_per_day, note) values ('00000000-0000-0000-0000-00000000000f', 'annual', '2027-03-08', '2027-03-09', 8, '대신 등록')$$) = 1, 'an L1 puts leave in for the L2 above (same team)');
select pg_temp.check((select created_by from list_team_leave('2027-03-01', '2027-03-31', array['00000000-0000-0000-0000-00000000000f']::uuid[]) where note = '대신 등록') = '00000000-0000-0000-0000-00000000000c', '… who put it in is kept (list_team_leave gives created_by)');
select pg_temp.expect_error($$insert into leave_requests (user_id, leave_type, start_date, end_date, hours_per_day) values ('00000000-0000-0000-0000-000000000011', 'annual', '2027-03-10', '2027-03-10', 8)$$, 'not for someone of another team (시험팀)');
select pg_temp.expect_error($$insert into leave_requests (user_id, leave_type, start_date, end_date, hours_per_day, created_by) values ('00000000-0000-0000-0000-00000000000f', 'annual', '2027-03-11', '2027-03-11', 8, '00000000-0000-0000-0000-00000000000f')$$, 'always as yourself (created_by is you)');
select pg_temp.check(pg_temp.affected($$update leave_requests set note = '대신 등록' where note = '대신 등록'$$) = 1, 'who put it in may change it too (0038; before: only the person and admins)');
reset role;
select pg_temp.check((select count(*) from team_news where kind = 'leave' and tab = 'work' and team = '설계팀' and actor_id = '00000000-0000-0000-0000-00000000000c') = 1, '새로운 소식 → 업무: 일정 등록, for the person''s team, by who put it in');
select pg_temp.check((select title from team_news where kind = 'leave') = (select name from profiles where id = '00000000-0000-0000-0000-00000000000f') || ' · Annual leave', '… the person and the kind');
select pg_temp.check((select detail from team_news where kind = 'leave') = '03/08–03/09 · 대신 등록', '… the dates and the reason');
set role authenticated;
-- the L2 puts one in for the L1 below: both ways
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check(pg_temp.affected($$insert into leave_requests (user_id, leave_type, start_date, end_date, hours_per_day, note) values ('00000000-0000-0000-0000-00000000000c', 'biz_trip', '2027-03-15', '2027-03-15', 8, '출장 대신')$$) = 1, 'an L2 puts one in for the L1 below');
select pg_temp.check(pg_temp.affected($$delete from leave_requests where user_id = '00000000-0000-0000-0000-00000000000c' and leave_type = 'parental'$$) = 0, 'not delete what the person put in themselves');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check(pg_temp.affected($$delete from leave_requests where note = '대신 등록'$$) = 0, 'someone else cannot delete it');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$delete from leave_requests where note = '대신 등록'$$) = 1, 'who put it in deletes it');
select pg_temp.check(pg_temp.affected($$delete from leave_requests where note = '출장 대신'$$) = 1, 'the person deletes what was put in for them');
reset role;
select pg_temp.check((select count(*) from team_news where kind = 'leave') = 0, 'deleting takes its news away');

-- ── 0033 게시판 온보딩안내서: everyone edits it; the tag stays on; each edit is kept (when, who, what, 수정 내용) ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into board_posts (id, title, body, body_text, tags) values ('00000000-0000-0000-0000-0000000000b5', '첫 출근 안내', '{"type":"doc"}', '사원증 받기', array['온보딩안내서']);
insert into board_posts (id, title, body, body_text, tags) values ('00000000-0000-0000-0000-0000000000b6', '점심 모임', '{"type":"doc"}', '금요일', array['일반']);
update board_posts set body_text = '금요일 12시' where id = '00000000-0000-0000-0000-0000000000b6';
select pg_temp.check((select count(*) from board_post_edits) = 0, 'writing an 온보딩안내서 post is not an edit; edits of other posts are not kept');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select update_board_post('00000000-0000-0000-0000-0000000000b5', '첫 출근 안내', '{"type":"doc","content":[]}', '사원증 받기 · 노트북 받기', array['온보딩안내서'], '  노트북 받는 곳 추가  ');
select pg_temp.check((select body_text = '사원증 받기 · 노트북 받기' and author_id = '00000000-0000-0000-0000-00000000000c' from board_posts where id = '00000000-0000-0000-0000-0000000000b5'), 'someone else (another team) edits an 온보딩안내서 post; the author stays');
select pg_temp.check((select editor_id = '00000000-0000-0000-0000-000000000011' and changed = array['본문'] and note = '노트북 받는 곳 추가' and edited_at <= now() from board_post_edits), '… the edit is kept: who, what changed, 수정 내용 (date too)');
select pg_temp.expect_error($$select update_board_post('00000000-0000-0000-0000-0000000000b5', '첫 출근 안내', '{"type":"doc"}', 'x', array['일반'], '')$$, '… but cannot take the 온보딩안내서 tag off');
select pg_temp.check(pg_temp.affected($$update board_posts set title = '첫 출근 안내 (12월)', tags = array['온보딩안내서', '공지사항'] where id = '00000000-0000-0000-0000-0000000000b5'$$) = 1, 'a plain update counts too');
select pg_temp.check((select count(*) from board_post_edits where note = '' and changed = array['제목', '태그']) = 1, '… kept without a note, with what changed (제목 · 태그)');
select pg_temp.expect_error($$select update_board_post('00000000-0000-0000-0000-0000000000b6', '점심 모임', '{"type":"doc"}', 'x', array['일반'], '')$$, 'other posts stay the author''s (and admins'')');
select pg_temp.check(pg_temp.affected($$delete from board_posts where id = '00000000-0000-0000-0000-0000000000b5'$$) = 0, 'everyone edits it, but only the author or an admin deletes it');
select pg_temp.expect_error($$insert into board_post_edits (post_id, changed) values ('00000000-0000-0000-0000-0000000000b5', array['제목'])$$, 'nobody writes the history by hand');
select pg_temp.expect_error($$update board_post_edits set note = 'x'$$, '… nor changes it');
select pg_temp.expect_error($$delete from board_post_edits$$, '… nor deletes it');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select set_board_pin('00000000-0000-0000-0000-0000000000b5', true);
select pg_temp.check((select count(*) from board_post_edits) = 2, 'everyone reads the history; pinning is not an edit');
reset role;
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from board_post_edits$$, 'anon cannot read the history');
select set_config('request.jwt.claims', '', false);
reset role;
delete from board_posts where id in ('00000000-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-0000000000b6');
select pg_temp.check((select count(*) from board_post_edits) = 0, 'deleting a post takes its history with it');

-- ── 칩 글자 수 (0034) ─────────────────────────────────────────────────────
-- one value for the team: everyone reads it, only an admin changes it, 5–12
select pg_temp.check((select chip_chars = 8 from org_settings), 'chips show 8 characters by default');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select chip_chars from org_settings) = 8, 'a member reads the chip size');
select pg_temp.check(pg_temp.affected($$update org_settings set chip_chars = 10 where id = 1$$) = 0, 'a member cannot change it');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.affected($$update org_settings set chip_chars = 10 where id = 1$$) = 1, 'an admin changes it');
select pg_temp.expect_error($$update org_settings set chip_chars = 4 where id = 1$$, '… not below 5');
select pg_temp.expect_error($$update org_settings set chip_chars = 13 where id = 1$$, '… nor above 12');
update org_settings set chip_chars = 8 where id = 1;
reset role;

-- ── 카드의 Project · Type 바꾸기 (0035) ─────────────────────────────────────
-- your own card's task rows and their Daily Log go to another Project · Type; a task of the same name there
-- takes the moved one in; a new project gives the next Task ID number; the card's merges are undone
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into kanban_cards (id, user_id, group_project_id, work_type_id, description, status)
  select '00000000-0000-0000-0000-0000000000a7', auth.uid(), gp.id, (select id from work_types where name = '개발-설계변경'), '시험 장비 점검', 'doing' from group_projects gp where gp.system_key = 'general';
insert into kanban_cards (id, user_id, group_project_id, work_type_id, description, status)
  select '00000000-0000-0000-0000-0000000000a8', auth.uid(), gp.id, (select id from work_types where name = '개발-선행검토'), '도면 정리', 'wait' from group_projects gp where gp.system_key = 'general';
insert into kanban_cards (id, user_id, group_project_id, work_type_id, description, status)
  select '00000000-0000-0000-0000-0000000000a9', auth.uid(), gp.id, (select id from work_types where name = '검증-시제품'), '도면 정리', 'backlog' from group_projects gp where gp.system_key = 'meeting';
select merge_kanban_cards('00000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000a7');
insert into kanban_moves (card_id, user_id, from_status, to_status) values ('00000000-0000-0000-0000-0000000000a8', auth.uid(), 'backlog', 'wait');
insert into time_slots (user_id, work_date, slot_index, group_project_id, label, work_type_id, description)
  select auth.uid(), '2026-12-02', i, gp.id, '일반업무', (select id from work_types where name = '개발-설계변경'), case when i = 22 then '다른 일' else '시험 장비 점검' end
  from group_projects gp, generate_series(20, 22) i where gp.system_key = 'general';
insert into time_slots (user_id, work_date, slot_index, group_project_id, label, work_type_id, description)
  select auth.uid(), '2026-12-02', 23, gp.id, '일반업무', (select id from work_types where name = '개발-선행검토'), '도면 정리' from group_projects gp where gp.system_key = 'general';
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_error($$select retag_tasks(array['00000000-0000-0000-0000-0000000000a7'::uuid], (select id from group_projects where system_key = 'meeting'), '회의', null)$$, 'you change only your own cards'' Project · Type');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select retag_tasks(array['00000000-0000-0000-0000-0000000000a7'::uuid], gen_random_uuid(), 'x', null)$$, 'only to a project that can be picked');
select retag_tasks(array['00000000-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-0000000000a8']::uuid[], (select id from group_projects where system_key = 'meeting'), '회의', (select id from work_types where name = '검증-시제품'));
reset role;
select pg_temp.check((select group_project_id = (select id from group_projects where system_key = 'meeting') and work_type_id = (select id from work_types where name = '검증-시제품') and label = '' and status = 'doing' from kanban_cards where id = '00000000-0000-0000-0000-0000000000a7'),
  'the card''s task moves to the new Project · Type (and stays Doing)');
select pg_temp.check((select project_no from kanban_cards where id = '00000000-0000-0000-0000-0000000000a7') = (select max(project_no) from kanban_cards where group_project_id = (select id from group_projects where system_key = 'meeting')),
  '… with the next Task ID number of the new project');
select pg_temp.check(not exists (select 1 from kanban_cards where id = '00000000-0000-0000-0000-0000000000a8')
  and (select count(*) from kanban_moves where card_id = '00000000-0000-0000-0000-0000000000a9') = 1
  and (select status from kanban_cards where id = '00000000-0000-0000-0000-0000000000a9') = 'backlog',
  'a task of the same name there takes the moved one in (its moves go along; not Doing, so its column stays)');
select pg_temp.check((select count(*) from time_slots where user_id = '00000000-0000-0000-0000-00000000000c' and work_date = '2026-12-02' and group_project_id = (select id from group_projects where system_key = 'meeting') and work_type_id = (select id from work_types where name = '검증-시제품') and label = '회의') = 3,
  'the Daily Log half hours of those tasks move too (with the new project''s label)');
select pg_temp.check((select description from time_slots where user_id = '00000000-0000-0000-0000-00000000000c' and work_date = '2026-12-02' and slot_index = 22 and group_project_id = (select id from group_projects where system_key = 'general')) = '다른 일',
  '… another Task of the old Project · Type stays where it was');
select pg_temp.check((select undone_at is not null from kanban_merges where user_id = '00000000-0000-0000-0000-00000000000c' and group_project_id = (select id from group_projects where system_key = 'general') and from_type = (select id from work_types where name = '개발-선행검토')),
  'the merge the moved card was in is undone');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select retag_tasks(array['00000000-0000-0000-0000-0000000000a7']::uuid[], (select id from group_projects where system_key = 'meeting'), '회의', (select id from work_types where name = '검증-시제품'));
select pg_temp.check((select count(*) from kanban_cards where id in ('00000000-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-0000000000a9')) = 2, 'moving to where it already is changes nothing');
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select retag_tasks(array['00000000-0000-0000-0000-0000000000a7']::uuid[], '00000000-0000-0000-0000-000000000000', 'x', null)$$, 'anon cannot change cards');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 수정 제안 거절 사유 · 다시 요청 · 잔여휴가 (0036) ────────────────────────
-- c (L1) declines f's (L2) proposal with a reason; f reads it and asks again (once); L3s and admins set remaining leave
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
insert into correction_proposals (id, owner_id, author_id, work_date, items, note) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000f', '2026-12-03', '[{"slots":[18]},{"slots":[19]}]', '');
select pg_temp.expect_error($$insert into correction_proposals (owner_id, author_id, work_date, items, resent_from) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000f', '2026-12-03', '[{"slots":[18]}]', '00000000-0000-0000-0000-0000000000b1')$$, 'an open proposal is not asked again');
select pg_temp.expect_error($$insert into correction_proposals (owner_id, author_id, work_date, items, answer_note) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000f', '2026-12-03', '[{"slots":[18]}]', 'x')$$, 'a new proposal has no answer');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select answer_proposal('00000000-0000-0000-0000-0000000000b1', '{}', repeat('가', 1001))$$, 'a reason of at most 1000 characters');
select answer_proposal('00000000-0000-0000-0000-0000000000b1', '{1}', '  18시는 회의가 맞습니다  ');
select pg_temp.check((select status = 'answered' and applied = '{1}' and answer_note = '18시는 회의가 맞습니다' and author_read_at is null from correction_proposals where id = '00000000-0000-0000-0000-0000000000b1'),
  'the person answers with a reason (trimmed); unread for the author');
select mark_proposals_read(array['00000000-0000-0000-0000-0000000000b1']::uuid[]);
select pg_temp.check((select author_read_at is null from correction_proposals where id = '00000000-0000-0000-0000-0000000000b1'), 'only the author marks the answer read');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_error($$insert into correction_proposals (owner_id, author_id, work_date, items, resent_from) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000e', '2026-12-03', '[{"slots":[18]}]', '00000000-0000-0000-0000-0000000000b1')$$, 'only the author asks their proposal again');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select mark_proposals_read(array['00000000-0000-0000-0000-0000000000b1']::uuid[]);
select pg_temp.check((select author_read_at is not null from correction_proposals where id = '00000000-0000-0000-0000-0000000000b1'), 'the author reads the answer');
insert into correction_proposals (owner_id, author_id, work_date, items, note, resent_from) values
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000f', '2026-12-03', '[{"slots":[18]}]', '회의록에 18시 회의가 없습니다', '00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from correction_proposals where resent_from = '00000000-0000-0000-0000-0000000000b1' and status = 'open' and note = '회의록에 18시 회의가 없습니다') = 1,
  'the author asks again (the lines not applied, with a reason)');
select pg_temp.expect_error($$insert into correction_proposals (owner_id, author_id, work_date, items, resent_from) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000f', '2026-12-03', '[{"slots":[18]}]', '00000000-0000-0000-0000-0000000000b1')$$, '… once per proposal');
reset role;

-- 잔여휴가: L1 and L2 cannot set it; an L3 sets it for anyone, everyone reads it; an admin clears it
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select set_leave_balance('00000000-0000-0000-0000-00000000000c', '2026-12-04', 20)$$, 'an L1 cannot set remaining leave (not even their own)');
select pg_temp.expect_error($$insert into leave_balances (user_id, base_date, base_days) values ('00000000-0000-0000-0000-00000000000c', '2026-12-04', 20)$$, '… nor write the table');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.expect_error($$select set_leave_balance('00000000-0000-0000-0000-00000000000c', '2026-12-04', 20)$$, 'an L2 cannot set remaining leave');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select set_leave_balance('00000000-0000-0000-0000-00000000000c', '2026-12-04', 12.5);
select set_leave_balance('00000000-0000-0000-0000-00000000000c', '2026-12-05', 11);
select pg_temp.expect_error($$select set_leave_balance('00000000-0000-0000-0000-00000000000c', null, 3)$$, 'a remaining leave needs its day');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select base_date = '2026-12-05' and base_days = 11 and updated_by = '00000000-0000-0000-0000-00000000000e' from leave_balances where user_id = '00000000-0000-0000-0000-00000000000c'),
  'an L3 sets someone''s remaining leave (the second time replaces it) and everyone reads it');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select set_leave_balance('00000000-0000-0000-0000-00000000000c', null, null);
select pg_temp.check(not exists (select 1 from leave_balances where user_id = '00000000-0000-0000-0000-00000000000c'), 'an admin clears it');
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from leave_balances$$, 'anon cannot read remaining leave');
select pg_temp.expect_error($$select mark_proposals_read(array[]::uuid[])$$, 'anon cannot mark answers read');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 공지 읽음 확인 · 연차 자동 발생 · Gantt Planner (0037) ──────────────────────
-- 공지 읽음 확인: an L1 writes a notice and a plain post; an L2 reads the notice
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into board_posts (id, title, tags) values ('00000000-0000-0000-0000-0000000000c1', '12월 안전 교육', array['공지사항']);
insert into board_posts (id, title, tags) values ('00000000-0000-0000-0000-0000000000c2', '동호회', array['일반']);
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
insert into board_reads (post_id) values ('00000000-0000-0000-0000-0000000000c1');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from board_post_reads('00000000-0000-0000-0000-0000000000c1') where user_id = '00000000-0000-0000-0000-000000000011') = 1, 'the author sees who has read the notice');
select pg_temp.expect_error($$select * from board_post_reads('00000000-0000-0000-0000-0000000000c2')$$, '… only of a 공지사항 post');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.expect_error($$select * from board_post_reads('00000000-0000-0000-0000-0000000000c1')$$, 'an L2 who did not write it does not see the reads');
select pg_temp.expect_error($$select renotify_board_post('00000000-0000-0000-0000-0000000000c1')$$, '… nor sends it again');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check((select count(*) from board_post_reads('00000000-0000-0000-0000-0000000000c1')) = 1, 'an L3 sees the reads');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from board_post_reads('00000000-0000-0000-0000-0000000000c1')) = 1, 'an admin sees the reads');
reset role;
update board_posts set updated_at = '2026-12-01 09:00+09' where id = '00000000-0000-0000-0000-0000000000c1';
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(renotify_board_post('00000000-0000-0000-0000-0000000000c1') is not null, 'the author sends the notice again');
select pg_temp.check((select renotified_at is not null and updated_at < renotified_at from board_posts where id = '00000000-0000-0000-0000-0000000000c1'), '다시 알림 is stamped; the post does not count as edited');
update board_posts set renotified_at = null, title = '12월 안전 교육 (장소 변경)' where id = '00000000-0000-0000-0000-0000000000c1';
select pg_temp.check((select renotified_at is not null and title like '%장소 변경%' from board_posts where id = '00000000-0000-0000-0000-0000000000c1'), 'an edit keeps 다시 알림 (only renotify_board_post sets it)');
reset role;
delete from board_posts where id in ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c2');

-- 입사일: L1 cannot set it; an L3 sets it, a remaining leave by hand sits beside it; clearing one keeps the other
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select set_hire_date('00000000-0000-0000-0000-00000000000c', '2024-03-04')$$, 'an L1 cannot set a hire date');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select set_hire_date('00000000-0000-0000-0000-00000000000c', '2024-03-04');
select pg_temp.check((select hire_date = '2024-03-04' and base_date is null and base_days is null from leave_balances where user_id = '00000000-0000-0000-0000-00000000000c'), 'an L3 sets a hire date (no remaining leave by hand)');
select set_leave_balance('00000000-0000-0000-0000-00000000000c', '2026-12-04', 10);
select pg_temp.check((select hire_date = '2024-03-04' and base_days = 10 from leave_balances where user_id = '00000000-0000-0000-0000-00000000000c'), '… and a remaining leave by hand beside it');
select pg_temp.expect_error($$select set_hire_date('00000000-0000-0000-0000-00000000000c', current_date + 400)$$, 'a hire date far in the future is refused');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select set_leave_balance('00000000-0000-0000-0000-00000000000c', null, null);
select pg_temp.check((select hire_date = '2024-03-04' and base_date is null from leave_balances where user_id = '00000000-0000-0000-0000-00000000000c'), 'clearing the remaining leave keeps the hire date');
select set_leave_balance('00000000-0000-0000-0000-00000000000c', '2026-12-05', 3);
select set_hire_date('00000000-0000-0000-0000-00000000000c', null);
select pg_temp.check((select hire_date is null and base_days = 3 from leave_balances where user_id = '00000000-0000-0000-0000-00000000000c'), 'clearing the hire date keeps the remaining leave');
select set_leave_balance('00000000-0000-0000-0000-00000000000c', null, null);
select pg_temp.check(not exists (select 1 from leave_balances where user_id = '00000000-0000-0000-0000-00000000000c'), 'with neither, the row goes');
reset role;
select pg_temp.expect_error($$insert into leave_balances (user_id, base_date) values ('00000000-0000-0000-0000-00000000000c', '2026-12-05')$$, 'a remaining leave needs both its day and its days');
select pg_temp.expect_error($$insert into leave_balances (user_id) values ('00000000-0000-0000-0000-00000000000c')$$, 'a row needs a hire date or a remaining leave');

-- Gantt Planner: everyone adds and reads; the one who added it, L3s and admins change or delete it
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into plan_events (id, title, kind, start_date, end_date, important) values ('00000000-0000-0000-0000-0000000000d1', '시제품 1차 출하', 'milestone', '2026-12-18', '2026-12-18', true);
select pg_temp.check((select created_by = '00000000-0000-0000-0000-00000000000c' and assignees = '{}' from plan_events where id = '00000000-0000-0000-0000-0000000000d1'), 'an L1 adds a team milestone (nobody chosen = the whole team)');
select pg_temp.expect_error($$insert into plan_events (title, start_date, end_date, created_by) values ('남의 이름', '2026-12-10', '2026-12-11', '00000000-0000-0000-0000-00000000000e')$$, 'nobody adds as someone else');
select pg_temp.expect_error($$insert into plan_events (title, kind, start_date, end_date) values ('이틀 마일스톤', 'milestone', '2026-12-10', '2026-12-11')$$, 'a milestone is one day');
select pg_temp.expect_error($$insert into plan_events (title, start_date, end_date) values ('거꾸로', '2026-12-11', '2026-12-10')$$, 'a bar ends on or after its start');
select pg_temp.expect_error($$insert into plan_events (title, start_date, end_date) values ('  ', '2026-12-10', '2026-12-11')$$, 'an event needs a name');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from plan_events where id = '00000000-0000-0000-0000-0000000000d1') = 1, 'an L2 reads it');
select pg_temp.check(pg_temp.affected($$update plan_events set title = 'x' where id = '00000000-0000-0000-0000-0000000000d1'$$) = 0
  and pg_temp.affected($$delete from plan_events where id = '00000000-0000-0000-0000-0000000000d1'$$) = 0, '… but neither changes nor deletes someone else''s');
insert into plan_events (id, title, start_date, end_date, assignees) values ('00000000-0000-0000-0000-0000000000d2', '설계 검토', '2026-12-07', '2026-12-11', array['00000000-0000-0000-0000-00000000000c']::uuid[]);
select pg_temp.check(pg_temp.affected($$update plan_events set end_date = '2026-12-12' where id = '00000000-0000-0000-0000-0000000000d2'$$) = 1, 'the one who added it changes it');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
update plan_events set title = '시제품 1차 출하 (확정)', created_by = '00000000-0000-0000-0000-00000000000e' where id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.check((select title like '%확정%' and created_by = '00000000-0000-0000-0000-00000000000c' from plan_events where id = '00000000-0000-0000-0000-0000000000d1'), 'an L3 changes anyone''s; who added it stays');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.affected($$delete from plan_events$$) = 2, 'an admin deletes any');
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from plan_events$$, 'anon cannot read the planner');
select pg_temp.expect_error($$select * from board_post_reads('00000000-0000-0000-0000-0000000000c1')$$, 'anon cannot read notice reads');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0038 일정 수정: the person, whoever put it in, an admin; whose / who put it in / when stay; the news follows ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into leave_requests (id, user_id, leave_type, start_date, end_date, hours_per_day, note) values ('00000000-0000-0000-0000-0000000000f8', '00000000-0000-0000-0000-00000000000f', 'annual', '2027-04-05', '2027-04-06', 8, '대신 넣은 휴가');
select pg_temp.check(pg_temp.affected($$update leave_requests set leave_type = 'biz_trip', end_date = '2027-04-07', note = '출장으로 바꿈' where id = '00000000-0000-0000-0000-0000000000f8'$$) = 1, 'who put it in changes it');
update leave_requests set user_id = '00000000-0000-0000-0000-00000000000c', created_by = '00000000-0000-0000-0000-00000000000f', created_at = '2020-01-01' where id = '00000000-0000-0000-0000-0000000000f8';
reset role;
select pg_temp.check((select user_id = '00000000-0000-0000-0000-00000000000f' and created_by = '00000000-0000-0000-0000-00000000000c' and created_at > '2026-01-01' from leave_requests where id = '00000000-0000-0000-0000-0000000000f8'), '… whose leave it is, who put it in and when stay');
select pg_temp.check((select title from team_news where kind = 'leave' and ref_id = '00000000-0000-0000-0000-0000000000f8') = (select name from profiles where id = '00000000-0000-0000-0000-00000000000f') || ' · Business trip', 'the 새로운 소식 follows the new kind');
select pg_temp.check((select detail from team_news where kind = 'leave' and ref_id = '00000000-0000-0000-0000-0000000000f8') = '04/05–04/07 · 출장으로 바꿈', '… and the new dates and reason');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check(pg_temp.affected($$update leave_requests set note = '본인이 고침' where id = '00000000-0000-0000-0000-0000000000f8'$$) = 1, 'the person changes it');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check(pg_temp.affected($$update leave_requests set note = '남이 고침' where id = '00000000-0000-0000-0000-0000000000f8'$$) = 0, 'someone else does not');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.affected($$update leave_requests set hours_per_day = 4 where id = '00000000-0000-0000-0000-0000000000f8'$$) = 1, 'an admin does');
select pg_temp.expect_error($$update leave_requests set end_date = '2027-04-01' where id = '00000000-0000-0000-0000-0000000000f8'$$, 'an edit still ends on or after its start');
reset role;
select pg_temp.check((select note = '본인이 고침' and hours_per_day = 4 from leave_requests where id = '00000000-0000-0000-0000-0000000000f8'), '… the edits that were allowed are kept');
delete from leave_requests where id = '00000000-0000-0000-0000-0000000000f8';
select pg_temp.check((select count(*) from team_news where kind = 'leave' and ref_id = '00000000-0000-0000-0000-0000000000f8') = 0, 'deleting it takes its news away');

-- ── 0039 Daily Kanban Repeat: a column of its own, a mark that stays while the card is Doing ──
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into kanban_cards (id, user_id, label, description, status, repeat) values ('00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-00000000000c', '회의', '위클리', 'repeat', true);
select pg_temp.check((select status::text = 'repeat' and repeat from kanban_cards where id = '00000000-0000-0000-0000-0000000000c9'), 'L1 puts a card in Repeat, marked as a Repeat card');
insert into kanban_moves (card_id, user_id, from_status, to_status, reason) values ('00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-00000000000c', 'repeat', 'doing', 'log');
select pg_temp.check(pg_temp.affected($$update kanban_cards set status = 'doing' where id = '00000000-0000-0000-0000-0000000000c9'$$) = 1 and (select repeat from kanban_cards where id = '00000000-0000-0000-0000-0000000000c9'), '… logged it is Doing and keeps the mark');
select pg_temp.check((select count(*) from kanban_moves where card_id = '00000000-0000-0000-0000-0000000000c9' and from_status = 'repeat') = 1, 'moves out of Repeat are kept like any other');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check(pg_temp.affected($$update kanban_cards set repeat = false where id = '00000000-0000-0000-0000-0000000000c9'$$) = 0, 'another L1 cannot change that mark');
reset role;
select pg_temp.check((select column_default from information_schema.columns where table_name = 'kanban_cards' and column_name = 'repeat') = 'false', 'cards are not Repeat cards unless marked');
delete from kanban_cards where id = '00000000-0000-0000-0000-0000000000c9';

-- ── 0042 Galaxy: 모멘트 (whoever sees the card writes; the writer and admins change; AI tags only come off) ──
reset role;
insert into kanban_cards (id, user_id, group_project_id, description, status) select '00000000-0000-0000-0000-0000000042a1', '00000000-0000-0000-0000-00000000000c', id, '센서 보정', 'doing' from group_projects where system_key = 'general';
insert into kanban_cards (id, user_id, group_project_id, description, status) select '00000000-0000-0000-0000-0000000042a2', '00000000-0000-0000-0000-00000000000c', id, '회로도 1차', 'done' from group_projects where system_key = 'general';
insert into kanban_cards (id, user_id, group_project_id, description, status) select '00000000-0000-0000-0000-0000000042a3', '00000000-0000-0000-0000-000000000011', id, '다른 줄의 일', 'doing' from group_projects where system_key = 'general';
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into task_moments (id, card_id, title, body, images, tags) values ('00000000-0000-0000-0000-0000000042b1', '00000000-0000-0000-0000-0000000042a1', '필터 값 변경', '[[GEN-0002 회로도 1차]]의 RC 필터 값을 바꿈.', array['00000000-0000-0000-0000-00000000000c/a.webp'], array['회로', '결정']);
select pg_temp.check((select author_id = '00000000-0000-0000-0000-00000000000c' and edited_at is null from task_moments where id = '00000000-0000-0000-0000-0000000042b1'), 'L1 writes a moment on their card, as themselves');
select pg_temp.expect_error($$insert into task_moments (card_id, title, ai_tags) values ('00000000-0000-0000-0000-0000000042a1', 'AI인 척', array['EMC'])$$, 'nobody writes AI tags');
select pg_temp.expect_error($$insert into task_moments (card_id, title, author_id) values ('00000000-0000-0000-0000-0000000042a1', '남의 이름', '00000000-0000-0000-0000-00000000000f')$$, 'nobody writes as someone else');
select pg_temp.expect_error($$insert into task_moments (card_id, title) values ('00000000-0000-0000-0000-0000000042a3', '안 보이는 카드')$$, 'nobody writes on a card they cannot see');
select pg_temp.expect_error($$insert into task_moments (card_id, title, tags) values ('00000000-0000-0000-0000-0000000042a1', '태그', array['#결정'])$$, 'a tag has no # or spaces');
select pg_temp.expect_error($$insert into task_moments (card_id, title, body) values ('00000000-0000-0000-0000-0000000042a1', '긴 글', repeat('가', 2001))$$, 'a moment is 2000 characters at most');
select pg_temp.expect_error($$insert into task_moments (card_id, title, images) values ('00000000-0000-0000-0000-0000000042a1', '사진', array['a','b','c','d','e'])$$, 'a moment holds 4 pictures at most');
select pg_temp.expect_error($$insert into task_moments (card_id, title) values ('00000000-0000-0000-0000-0000000042a1', '  ')$$, 'a moment needs a title');
update task_moments set title = '필터 값 변경 (확정)', card_id = '00000000-0000-0000-0000-0000000042a2', created_at = '2020-01-01' where id = '00000000-0000-0000-0000-0000000042b1';
select pg_temp.check((select title like '%확정%' and card_id = '00000000-0000-0000-0000-0000000042a1' and created_at > '2026-01-01' and edited_at is not null from task_moments where id = '00000000-0000-0000-0000-0000000042b1'), 'the writer edits it; its card and time stay; edited is marked');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from task_moments where id = '00000000-0000-0000-0000-0000000042b1') = 1, 'the L2 above sees the moment (they see the card)');
insert into task_moments (id, card_id, title) values ('00000000-0000-0000-0000-0000000042b2', '00000000-0000-0000-0000-0000000042a1', '지그 첫 측정');
select pg_temp.check((select author_id = '00000000-0000-0000-0000-00000000000f' from task_moments where id = '00000000-0000-0000-0000-0000000042b2'), '… and writes one on it too');
select pg_temp.check(pg_temp.affected($$update task_moments set title = 'x' where id = '00000000-0000-0000-0000-0000000042b1'$$) = 0
  and pg_temp.affected($$delete from task_moments where id = '00000000-0000-0000-0000-0000000042b1'$$) = 0, '… but neither changes nor deletes someone else''s');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check((select count(*) from task_moments) = 0, 'an L2 in another line sees none of them');
reset role;
create temp table moment_edit_42 as select edited_at from task_moments where id = '00000000-0000-0000-0000-0000000042b1';
grant select on moment_edit_42 to authenticated;
set role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
update task_moments set ai_tags = array['RC필터', '노이즈'], ai_tagged_at = now() where id = '00000000-0000-0000-0000-0000000042b1';
select set_config('request.jwt.claims', '', false);
reset role;
select pg_temp.check((select ai_tags = array['RC필터', '노이즈'] and ai_tagged_at is not null from task_moments where id = '00000000-0000-0000-0000-0000000042b1'), 'the server adds AI tags');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select edited_at from task_moments where id = '00000000-0000-0000-0000-0000000042b1') = (select edited_at from moment_edit_42), 'AI tags do not count as an edit');
update task_moments set ai_tags = array['노이즈', '새태그'], ai_tagged_at = null where id = '00000000-0000-0000-0000-0000000042b1';
select pg_temp.check((select ai_tags = array['노이즈'] and ai_tagged_at is not null from task_moments where id = '00000000-0000-0000-0000-0000000042b1'), 'the writer takes an AI tag off, but cannot add one');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.affected($$delete from task_moments where id = '00000000-0000-0000-0000-0000000042b2'$$) = 1, 'an admin deletes any moment');
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from task_moments$$, 'anon cannot read moments');
select set_config('request.jwt.claims', '', false);
reset role;

-- ── 0042 Galaxy: AI 제안선 (seen by whoever sees both cards; decided by them through the function) ──
insert into galaxy_suggestions (id, group_project_id, card_a, card_b, reason, tags)
  select '00000000-0000-0000-0000-0000000042c1', id, '00000000-0000-0000-0000-0000000042a1', '00000000-0000-0000-0000-0000000042a2', '같은 필터 이야기', array['RC필터'] from group_projects where system_key = 'general';
select pg_temp.expect_error($$insert into galaxy_suggestions (group_project_id, card_a, card_b, reason) select id, '00000000-0000-0000-0000-0000000042a2', '00000000-0000-0000-0000-0000000042a1', '거꾸로' from group_projects where system_key = 'general'$$, 'a pair is stored one way (card_a < card_b)');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check((select count(*) from galaxy_suggestions) = 0, 'someone who cannot see the cards does not see the suggestion');
select pg_temp.expect_error($$select decide_galaxy_suggestion('00000000-0000-0000-0000-0000000042c1', 'dismissed')$$, '… nor decides it');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.check((select count(*) from galaxy_suggestions) = 1, 'the L2 above sees it');
select decide_galaxy_suggestion('00000000-0000-0000-0000-0000000042c1', 'confirmed');
select pg_temp.check((select status = 'confirmed' and decided_by = '00000000-0000-0000-0000-00000000000f' and decided_at is not null from galaxy_suggestions where id = '00000000-0000-0000-0000-0000000042c1'), '맞아요: confirmed, with who and when');
select decide_galaxy_suggestion('00000000-0000-0000-0000-0000000042c1', 'suggested');
select pg_temp.check((select status = 'suggested' and decided_by is null and decided_at is null from galaxy_suggestions where id = '00000000-0000-0000-0000-0000000042c1'), '되돌리기: suggested again');
select pg_temp.expect_error($$select decide_galaxy_suggestion('00000000-0000-0000-0000-0000000042c1', 'deleted')$$, 'only the three states');
select pg_temp.expect_error($$update galaxy_suggestions set status = 'dismissed'$$, 'nobody changes a suggestion directly');
select pg_temp.expect_error($$insert into galaxy_suggestions (group_project_id, card_a, card_b, reason) select id, '00000000-0000-0000-0000-0000000042a1', '00000000-0000-0000-0000-0000000042a2', 'x' from group_projects where system_key = 'general'$$, 'nobody adds a suggestion but the server');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select decide_galaxy_suggestion('00000000-0000-0000-0000-0000000042c1', 'dismissed');
select pg_temp.check((select status = 'dismissed' and decided_by = '00000000-0000-0000-0000-00000000000c' from galaxy_suggestions where id = '00000000-0000-0000-0000-0000000042c1'), 'the card''s owner says 아니에요');
reset role;
delete from kanban_cards where id in ('00000000-0000-0000-0000-0000000042a1', '00000000-0000-0000-0000-0000000042a2', '00000000-0000-0000-0000-0000000042a3');
select pg_temp.check((select count(*) from task_moments where id = '00000000-0000-0000-0000-0000000042b1') = 0 and (select count(*) from galaxy_suggestions) = 0, 'deleting a card takes its moments and suggestions away');

-- ── 0044 Galaxy 2단계: Galaxy AI settings (admins), the wiki record (server only), the run log (admins read) ──
reset role;
select pg_temp.check((select not galaxy_ai_enabled and galaxy_ai_monthly_usd = 10 from org_settings where id = 1), 'Galaxy AI starts off, with a US$10 monthly limit');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.affected($$update org_settings set galaxy_ai_enabled = true where id = 1$$) = 0, 'an L1 cannot turn Galaxy AI on');
select pg_temp.check((select count(*) from galaxy_ai_runs) = 0, '… nor reads the run log');
select pg_temp.expect_error($$select count(*) from galaxy_wikis$$, '… nor the wiki record');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
update org_settings set galaxy_ai_enabled = true, galaxy_ai_monthly_usd = 25 where id = 1;
select pg_temp.check((select galaxy_ai_enabled and galaxy_ai_monthly_usd = 25 from org_settings where id = 1), 'an admin turns it on and sets the limit');
select pg_temp.expect_error($$update org_settings set galaxy_ai_monthly_usd = 101 where id = 1$$, 'the limit is US$100 at most');
select pg_temp.expect_error($$select count(*) from galaxy_wikis$$, 'not even an admin reads the wiki record');
select pg_temp.expect_error($$insert into galaxy_ai_runs (kind) values ('night')$$, 'only the server writes the run log');
reset role;
set role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
insert into galaxy_wikis (group_project_id, store_id, files) select id, 'memstore_test', '{"/moments/GEN-0001/2026-12.md": {"id": "mem_1", "sha": "x"}}' from group_projects where system_key = 'general';
insert into galaxy_ai_runs (kind, model, moments, input_tokens, output_tokens, cost_usd) values ('tags', 'test-model', 3, 1200, 90, 0.000165);
insert into galaxy_ai_runs (kind, summary) values ('night', '{"projects": 1, "tagged": 3}');
select pg_temp.check((select count(*) from galaxy_wikis) = 1, 'the server keeps the wiki record');
select set_config('request.jwt.claims', '', false);
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) = 2 and sum(cost_usd) = 0.000165 from galaxy_ai_runs), 'an admin reads the run log and its cost');
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from galaxy_ai_runs$$, 'anon cannot read the run log');
select set_config('request.jwt.claims', '', false);
reset role;
update org_settings set galaxy_ai_enabled = false, galaxy_ai_monthly_usd = 10 where id = 1;
delete from galaxy_ai_runs;
delete from galaxy_wikis;

-- ── 0046 Galaxy 위키: M numbers per project, the Content kept, wiki pages · sub-pages · comments, 새로운 소식 → 위키 ──
reset role;
insert into kanban_cards (id, user_id, group_project_id, description, status) select '00000000-0000-0000-0000-0000000046a1', '00000000-0000-0000-0000-00000000000c', id, '센서 보정', 'doing' from group_projects where system_key = 'general';
insert into kanban_cards (id, user_id, group_project_id, description, status) select '00000000-0000-0000-0000-0000000046a2', '00000000-0000-0000-0000-00000000000c', id, '회의록', 'doing' from group_projects where system_key = 'meeting';
insert into kanban_cards (id, user_id, group_project_id, description, status) select '00000000-0000-0000-0000-0000000046a3', '00000000-0000-0000-0000-00000000000e', id, '다른 사람의 일', 'doing' from group_projects where system_key = 'general';
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
insert into task_moments (id, card_id, title, content) values ('00000000-0000-0000-0000-0000000046b1', '00000000-0000-0000-0000-0000000046a1', '첫 측정', '측정 셋업');
insert into task_moments (id, card_id, title, seq) values ('00000000-0000-0000-0000-0000000046b2', '00000000-0000-0000-0000-0000000046a1', '둘째 측정', 99);
insert into task_moments (id, card_id, title) values ('00000000-0000-0000-0000-0000000046b3', '00000000-0000-0000-0000-0000000046a2', '회의 결정');
select pg_temp.check((select seq = 1 and content = '측정 셋업' from task_moments where id = '00000000-0000-0000-0000-0000000046b1'), 'a moment gets M1 in its project and keeps the Work log Content');
select pg_temp.check((select seq = 2 and content is null from task_moments where id = '00000000-0000-0000-0000-0000000046b2'), 'the next one is M2 (a number given by the writer is not used)');
select pg_temp.check((select seq from task_moments where id = '00000000-0000-0000-0000-0000000046b3') = 1, 'another project starts at M1');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000011');
select pg_temp.check((select count(*) from task_moments where card_id = '00000000-0000-0000-0000-0000000046a1') = 0, 'an L2 in another line does not see those moments');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
insert into task_moments (id, card_id, title) values ('00000000-0000-0000-0000-0000000046b4', '00000000-0000-0000-0000-0000000046a3', '내 측정');
select pg_temp.check((select seq from task_moments where id = '00000000-0000-0000-0000-0000000046b4') = 3, 'another person''s moment in the same project is M3: the numbers count every moment');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
update task_moments set seq = 7, content = '바꾼 내용', title = '첫 측정 (고침)' where id = '00000000-0000-0000-0000-0000000046b1';
select pg_temp.check((select seq = 1 and content = '측정 셋업' and title = '첫 측정 (고침)' from task_moments where id = '00000000-0000-0000-0000-0000000046b1'), 'the writer edits the moment; its number and Content stay');
select pg_temp.expect_error($$insert into task_moments (card_id, title, content) values ('00000000-0000-0000-0000-0000000046a1', '긴 내용', repeat('가', 2001))$$, 'the Content is 2000 characters at most');

-- wiki pages: everyone reads; the writer and admins change and delete; one level of sub-pages in the same project
insert into wiki_pages (id, group_project_id, title, body, body_text) select '00000000-0000-0000-0000-0000000046c1', id, '시험 계획', '{"type":"doc","content":[]}', '시험 순서와 장비' from group_projects where system_key = 'general';
select pg_temp.check((select author_id = '00000000-0000-0000-0000-00000000000c' from wiki_pages where id = '00000000-0000-0000-0000-0000000046c1'), 'an L1 writes a wiki page, as themselves');
insert into wiki_pages (id, group_project_id, parent_id, title) select '00000000-0000-0000-0000-0000000046c2', id, '00000000-0000-0000-0000-0000000046c1', 'EMC 장비' from group_projects where system_key = 'general';
select pg_temp.check((select parent_id = '00000000-0000-0000-0000-0000000046c1' from wiki_pages where id = '00000000-0000-0000-0000-0000000046c2'), '… and a sub-page under it');
select pg_temp.expect_error($$insert into wiki_pages (group_project_id, parent_id, title) select id, '00000000-0000-0000-0000-0000000046c2', '셋째 단계' from group_projects where system_key = 'general'$$, 'no sub-page under a sub-page');
select pg_temp.expect_error($$insert into wiki_pages (group_project_id, parent_id, title) select id, '00000000-0000-0000-0000-0000000046c1', '다른 프로젝트' from group_projects where system_key = 'meeting'$$, 'a sub-page stays in its page''s project');
select pg_temp.expect_error($$insert into wiki_pages (group_project_id, title, author_id) select id, '남의 이름', '00000000-0000-0000-0000-00000000000e' from group_projects where system_key = 'general'$$, 'nobody writes a page as someone else');
select pg_temp.expect_error($$insert into wiki_pages (group_project_id, title) select id, '  ' from group_projects where system_key = 'general'$$, 'a page needs a title');
select pg_temp.check((select count(*) from team_news where ref_id = '00000000-0000-0000-0000-0000000046c1' and tab = 'wiki' and kind = 'wiki' and team is null and title = '시험 계획') = 1, 'a new page is news in 새로운 소식 → 위키, for everyone');
update wiki_pages set title = '시험 계획 v2', group_project_id = (select id from group_projects where system_key = 'meeting') where id = '00000000-0000-0000-0000-0000000046c1';
select pg_temp.check((select title = '시험 계획 v2' and group_project_id = (select id from group_projects where system_key = 'general') from wiki_pages where id = '00000000-0000-0000-0000-0000000046c1'), 'the writer edits the page; it stays in its project');
update wiki_pages set parent_id = '00000000-0000-0000-0000-0000000046c2' where id = '00000000-0000-0000-0000-0000000046c1';
select pg_temp.check((select parent_id is null from wiki_pages where id = '00000000-0000-0000-0000-0000000046c1'), 'a page does not move under another page');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select pg_temp.check((select count(*) from wiki_pages where id in ('00000000-0000-0000-0000-0000000046c1', '00000000-0000-0000-0000-0000000046c2')) = 2, 'another L1 reads the pages');
select pg_temp.check((select count(*) from team_news where ref_id = '00000000-0000-0000-0000-0000000046c1') = 1, '… and sees the news');
select pg_temp.check(pg_temp.affected($$update wiki_pages set title = 'x' where id = '00000000-0000-0000-0000-0000000046c1'$$) = 0
  and pg_temp.affected($$delete from wiki_pages where id = '00000000-0000-0000-0000-0000000046c1'$$) = 0, '… but neither changes nor deletes someone else''s page');
insert into wiki_comments (id, page_id, body) values ('00000000-0000-0000-0000-0000000046d1', '00000000-0000-0000-0000-0000000046c1', '장비 예약은 화요일');
select pg_temp.check((select author_id = '00000000-0000-0000-0000-00000000000e' from wiki_comments where id = '00000000-0000-0000-0000-0000000046d1'), 'anyone comments on a page, as themselves');
select pg_temp.expect_error($$insert into wiki_comments (page_id, body, author_id) values ('00000000-0000-0000-0000-0000000046c1', '남의 이름', '00000000-0000-0000-0000-00000000000c')$$, 'nobody comments as someone else');
select pg_temp.expect_error($$insert into wiki_comments (page_id, body) values ('00000000-0000-0000-0000-0000000046c1', ' ')$$, 'a comment needs text');
select pg_temp.expect_error($$update wiki_comments set body = 'x'$$, 'comments are not edited');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from wiki_comments where page_id = '00000000-0000-0000-0000-0000000046c1') = 1, 'the page''s writer reads the comment');
select pg_temp.check(pg_temp.affected($$delete from wiki_comments where id = '00000000-0000-0000-0000-0000000046d1'$$) = 0, '… but does not delete someone else''s comment');
reset role;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.affected($$update wiki_pages set title = 'EMC 장비 (관리자)' where id = '00000000-0000-0000-0000-0000000046c2'$$) = 1, 'an admin changes any page');
select pg_temp.check(pg_temp.affected($$delete from wiki_pages where id = '00000000-0000-0000-0000-0000000046c1'$$) = 1, '… and deletes any page');
select pg_temp.check((select parent_id is null and title = 'EMC 장비 (관리자)' from wiki_pages where id = '00000000-0000-0000-0000-0000000046c2'), 'its sub-page stays, as a top page');
select pg_temp.check((select count(*) from wiki_comments where page_id = '00000000-0000-0000-0000-0000000046c1') = 0
  and (select count(*) from team_news where ref_id = '00000000-0000-0000-0000-0000000046c1') = 0, 'the page''s comments and news go with it');
reset role;
set role anon;
select pg_temp.login('');
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($$select count(*) from wiki_pages$$, 'anon cannot read the wiki');
select pg_temp.expect_error($$select count(*) from wiki_comments$$, '… nor its comments');
select set_config('request.jwt.claims', '', false);
reset role;
delete from wiki_pages where id = '00000000-0000-0000-0000-0000000046c2';
delete from kanban_cards where id in ('00000000-0000-0000-0000-0000000046a1', '00000000-0000-0000-0000-0000000046a2', '00000000-0000-0000-0000-0000000046a3');
select pg_temp.check((select count(*) from team_news where kind = 'wiki') = 0 and (select count(*) from task_moments where id::text like '%0046b%') = 0, 'the 0046 test leaves nothing behind');
