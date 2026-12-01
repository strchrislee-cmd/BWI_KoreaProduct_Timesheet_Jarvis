-- Supabase 서울 이전(2026-12) 확인: 표마다 행 수 (옛 · 새 프로젝트에서 각각 실행해 비교).
select table_schema || '.' || table_name || ' ' ||
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
from information_schema.tables
where table_type = 'BASE TABLE'
  and (table_schema in ('public', 'private') or (table_schema = 'auth' and table_name in ('users', 'identities')))
order by 1;
