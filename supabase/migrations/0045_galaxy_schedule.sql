-- 0045 (2026-12-13) · Galaxy 2단계(B): the night schedule. Every night at 02:30 in Seoul the database calls the app
-- (api/galaxy/nightly.ts) with the schedule's secret made in 0022; the app does nothing while Galaxy AI is off (0044).
-- Needs 0022 and 0023 (the secret, pg_cron, pg_net) and 0044. pg_cron: not part of the local DB tests.
-- Safe to run again. To stop: select cron.unschedule('teamembedded-galaxy');

insert into private.push_settings (key, value)
values ('galaxy_url', 'https://teamembedded.vercel.app/api/galaxy/nightly')
on conflict (key) do nothing;

select cron.unschedule(jobid) from cron.job where jobname = 'teamembedded-galaxy';

select cron.schedule(
  'teamembedded-galaxy',
  '30 17 * * *', -- 17:30 UTC = 02:30 in Seoul
  $job$
  select net.http_post(
    url := (select value from private.push_settings where key = 'galaxy_url'),
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select value from private.push_settings where key = 'cron_secret')
    ),
    timeout_milliseconds := 180000
  )
  $job$
);
