-- 2026-11-30 · The schedule for the server push reminders (after 0022_push.sql). Every :00 and :30 the database
-- calls the app (api/push.ts) with the secret made in 0022; the app checks each person's half hour and pushes.
-- Uses the Supabase extensions pg_cron (schedules) and pg_net (calls an address).
-- Run once in the Supabase SQL Editor; safe to run again (the job is replaced).
-- To stop the server reminders: select cron.unschedule('teamembedded-reminders');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'teamembedded-reminders';

select cron.schedule(
  'teamembedded-reminders',
  '0,30 * * * *',
  $job$
  select net.http_post(
    url := (select value from private.push_settings where key = 'remind_url'),
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select value from private.push_settings where key = 'cron_secret')
    ),
    timeout_milliseconds := 25000
  )
  $job$
);
