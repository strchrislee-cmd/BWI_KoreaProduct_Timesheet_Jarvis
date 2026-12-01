-- Supabase 서울 이전(2026-12) 3단계: 새 프로젝트의 앱 데이터 비우기 (마이그레이션이 넣은 기본 데이터).
-- 옛 데이터를 넣기 직전에 새 프로젝트에만 실행합니다. 사용자가 있는 프로젝트(= 옛 프로젝트)에서는 실행을 거부합니다.
do $$
declare
  r record;
begin
  if exists (select 1 from auth.users) then
    raise exception '이 프로젝트에는 이미 사용자가 있습니다. 새(빈) 프로젝트가 아니므로 비우지 않습니다.';
  end if;
  for r in select schemaname, tablename from pg_tables where schemaname in ('public', 'private') loop
    execute format('truncate table %I.%I cascade', r.schemaname, r.tablename);
  end loop;
end $$;
