-- 2026-12-08 · 매일 백업. Every night at 03:00 in Seoul the database calls the app (api/backup.ts) with the schedule's
-- secret made in 0022. The app writes every table (the same JSON as 관리 → 백업) to the private Storage bucket
-- "backups" as daily/<date>.json, then deletes old copies: the last 7 days stay, and Mondays for 4 weeks.
-- Needs 0022 and 0023 (the secret, pg_cron, pg_net). Supabase Storage and pg_cron: not part of the local DB tests.
-- Safe to run again. To stop: select cron.unschedule('teamembedded-backup');

-- only the server (service role) reads and writes it: no policies for signed-in people
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('backups', 'backups', false, 52428800, array['application/json'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into private.push_settings (key, value)
values ('backup_url', 'https://teamembedded.vercel.app/api/backup')
on conflict (key) do nothing;

select cron.unschedule(jobid) from cron.job where jobname = 'teamembedded-backup';

select cron.schedule(
  'teamembedded-backup',
  '0 18 * * *', -- 18:00 UTC = 03:00 in Seoul
  $job$
  select net.http_post(
    url := (select value from private.push_settings where key = 'backup_url'),
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select value from private.push_settings where key = 'cron_secret')
    ),
    timeout_milliseconds := 60000
  )
  $job$
);
