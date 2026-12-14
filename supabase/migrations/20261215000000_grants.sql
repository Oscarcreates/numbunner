-- Table privileges. New Supabase projects don't grant table access to the API
-- roles automatically, so without this every query fails with
-- "permission denied". RLS policies still decide which rows each user sees.

grant usage on schema public to anon, authenticated, service_role;

-- Server code (service role) can do everything.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- Signed-in users: read their own rows (RLS limits them to user_id = auth.uid()).
grant select on
  public.profiles,
  public.admins,
  public.notification_prefs,
  public.wallets,
  public.wallet_transactions,
  public.payment_accounts,
  public.payments,
  public.otp_orders,
  public.numbers,
  public.messages,
  public.calls,
  public.api_keys
to authenticated;

-- Updates users may make themselves (column lists match the RLS policies).
grant update on public.notification_prefs to authenticated;
grant update (full_name, phone, country) on public.profiles to authenticated;
grant update (auto_renew, forward_to, browser_answer, voicemail) on public.numbers to authenticated;

-- Public catalogue: anyone can read prices that are on sale.
grant select on public.price_list, public.monthly_plans to anon, authenticated;
