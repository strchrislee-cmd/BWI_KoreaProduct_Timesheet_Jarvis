-- 2026-11-30 · Server push for the 30-minute reminder. Each browser that allows notifications saves its push
-- subscription; every :00 / :30 the server (api/push.ts, called by the schedule in 0023) checks whether the half
-- hour that just ended is empty and sends the reminder, so it comes even while the TeamEmbedded tab sleeps.
-- The push keys (VAPID) and the schedule's secret stay in the private schema (only the server reads them).
-- Run once in the Supabase SQL Editor; safe to run again. Then run 0023_push_schedule.sql.

-- ── 1) the browsers to remind ──
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 2000),
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  user_agent text not null default '' check (char_length(user_agent) <= 200),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz,
  last_error text
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists push_subscriptions_select on public.push_subscriptions;
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
drop policy if exists push_subscriptions_delete on public.push_subscriptions;
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_subscriptions from anon;
revoke insert, update on public.push_subscriptions from authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;

-- save this browser for me (a browser someone else used before — a shared PC — becomes mine)
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default '')
returns void language plpgsql security definer set search_path = public as $$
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

-- forget this browser (signing out)
create or replace function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- ── 2) server-only settings: push keys (made by the server on first use), the schedule's secret and address ──
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.push_settings (
  key text primary key,
  value text not null
);
insert into private.push_settings (key, value)
values ('cron_secret', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
       ('remind_url', 'https://teamembedded.vercel.app/api/push?action=remind')
on conflict (key) do nothing;
revoke all on private.push_settings from public, anon, authenticated;

create or replace function public.get_push_setting(p_key text)
returns text language sql stable security definer set search_path = public as $$
  select value from private.push_settings where key = p_key
$$;

-- first writer wins (two servers making keys at once keep the same pair)
create or replace function public.init_push_setting(p_key text, p_value text)
returns text language plpgsql security definer set search_path = public as $$
begin
  insert into private.push_settings (key, value) values (p_key, p_value) on conflict (key) do nothing;
  return (select value from private.push_settings where key = p_key);
end $$;

revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke all on function public.delete_push_subscription(text) from public, anon;
revoke all on function public.get_push_setting(text) from public, anon, authenticated;
revoke all on function public.init_push_setting(text, text) from public, anon, authenticated;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.delete_push_subscription(text) to authenticated;
grant execute on function public.get_push_setting(text) to service_role;
grant execute on function public.init_push_setting(text, text) to service_role;
