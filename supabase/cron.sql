-- Run once in the Supabase SQL editor after deploying. pg_cron calls our API routes
-- with CRON_SECRET (stored in Vault, never in this file).
--
--   select vault.create_secret('<same value as CRON_SECRET>', 'cron_secret');
--   select vault.create_secret('https://numbunner.online', 'app_url');

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.call_cron(p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url');
  v_secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret');
begin
  perform net.http_post(
    url := v_url || p_path,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end;
$$;
revoke all on function public.call_cron from public, anon, authenticated;

select cron.schedule('numbunner-otp-expire', '* * * * *', $$select public.call_cron('/api/cron/otp')$$);
select cron.schedule('numbunner-balances', '*/5 * * * *', $$select public.call_cron('/api/cron/balances')$$);
select cron.schedule('numbunner-renewals', '0 7 * * *', $$select public.call_cron('/api/cron/renewals')$$);
