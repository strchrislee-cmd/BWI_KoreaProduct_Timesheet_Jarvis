-- 2026-12-04 · 칩 글자 수: how many characters the chips on Home cards (Project · Type · 휴가 종류 · 소식 종류) and the
-- Quick add Task chips show before "…". Every chip is that wide, short names included, so the columns line up.
-- One value for the whole team; admins set it in 관리 (− / ＋). Name chips stay 5 characters.
-- Run once in the Supabase SQL Editor (after 0033); safe to run again.
alter table public.org_settings add column if not exists chip_chars integer not null default 8 check (chip_chars between 5 and 12);
