-- Numbunner schema. Money is always integer kobo (bigint). Every table has RLS on.
-- Users read/write only their own rows; admin work goes through the service role.

create extension if not exists pgcrypto;

-- ───────────────────────── Profiles & admins ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text,
  country text not null default 'Nigeria',
  created_at timestamptz not null default now()
);

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.notification_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  copy_codes boolean not null default false,
  renewal_reminders boolean not null default true,
  low_balance boolean not null default true
);

-- ───────────────────────── Wallet ─────────────────────────
create table public.wallets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  balance_kobo bigint not null default 0 check (balance_kobo >= 0),
  updated_at timestamptz not null default now()
);

create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('topup', 'charge', 'refund', 'adjustment')),
  amount_kobo bigint not null,
  reference text not null unique,
  description text not null,
  method text,
  status text not null default 'done' check (status in ('pending', 'done', 'failed')),
  created_at timestamptz not null default now()
);
create index on public.wallet_transactions (user_id, created_at desc);

-- Paystack customer + dedicated virtual account per user (assigned with consent).
create table public.payment_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  paystack_customer_code text,
  account_number text,
  account_name text,
  bank_name text,
  consented_at timestamptz,
  created_at timestamptz not null default now()
);

-- Pending card/transfer checkouts. The wallet is credited only by the webhook.
create table public.payments (
  reference text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  amount_kobo bigint not null check (amount_kobo > 0),
  purpose text not null default 'topup' check (purpose in ('topup', 'number', 'otp')),
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'success', 'failed', 'fulfilled')),
  created_at timestamptz not null default now()
);

/**
 * The only way balances change. Locks the wallet row, rejects a negative balance,
 * and is idempotent on reference: a repeated reference returns applied = false.
 */
create or replace function public.wallet_apply(
  p_user uuid,
  p_amount bigint,
  p_type text,
  p_reference text,
  p_description text,
  p_method text default null
) returns table (balance_kobo bigint, applied boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance bigint;
begin
  insert into wallets (user_id) values (p_user) on conflict (user_id) do nothing;
  select w.balance_kobo into v_balance from wallets w where w.user_id = p_user for update;

  -- Checked after taking the lock, so two concurrent calls with one reference can't both apply.
  if exists (select 1 from wallet_transactions t where t.reference = p_reference) then
    return query select v_balance, false;
    return;
  end if;

  if v_balance + p_amount < 0 then
    raise exception 'insufficient_funds' using errcode = 'P0001';
  end if;

  update wallets w set balance_kobo = w.balance_kobo + p_amount, updated_at = now()
  where w.user_id = p_user
  returning w.balance_kobo into v_balance;

  insert into wallet_transactions (user_id, type, amount_kobo, reference, description, method, status)
  values (p_user, p_type, p_amount, p_reference, p_description, p_method, 'done');

  return query select v_balance, true;
end;
$$;
revoke all on function public.wallet_apply from public, anon, authenticated;
grant execute on function public.wallet_apply to service_role;

-- ───────────────────────── Pricing ─────────────────────────
create table public.settings (
  key text primary key,
  value text not null
);
insert into public.settings (key, value) values
  ('fx_ngn_per_usd', '1650'),
  ('markup_percent', '35'),
  ('otp_window_minutes', '20'),
  ('call_forward_kobo_per_min', '4500'),
  ('call_out_kobo_per_min', '3800'),
  ('discount_3m_percent', '10'),
  ('discount_12m_percent', '20');

-- Quick OTP prices. provider_service is the provider's own product code.
create table public.price_list (
  id bigint generated always as identity primary key,
  provider text not null check (provider in ('textverified', '5sim')),
  service text not null,
  provider_service text not null,
  country text not null,            -- ISO 3166-1 alpha-2
  provider_country text not null,   -- provider's own country code/name
  cost_usd numeric(10, 4) not null,
  price_kobo bigint not null check (price_kobo > 0),
  stock integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (provider, service, country)
);

-- Monthly number prices per country and plan (Telnyx).
create table public.monthly_plans (
  country text not null,            -- ISO alpha-2
  country_name text not null,
  plan text not null check (plan in ('sms', 'sms_calls')),
  price_kobo bigint not null check (price_kobo > 0),
  stock integer not null default 0,
  active boolean not null default true,
  sort integer not null default 100,
  primary key (country, plan)
);

-- ───────────────────────── Quick OTP ─────────────────────────
create table public.otp_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('textverified', '5sim')),
  provider_order_id text,
  service text not null,
  country text not null,
  phone_e164 text,
  status text not null default 'waiting'
    check (status in ('waiting', 'received', 'cancelled', 'refunded', 'expired')),
  price_kobo bigint not null,
  cost_usd numeric(10, 4),
  code text,
  full_message text,
  received_at timestamptz,
  expires_at timestamptz not null,
  swaps integer not null default 0,
  reported_at timestamptz,
  report_note text,
  last_polled_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.otp_orders (user_id, created_at desc);
create index on public.otp_orders (status, expires_at) where status = 'waiting';

-- ───────────────────────── Monthly numbers ─────────────────────────
create table public.numbers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null default 'telnyx',
  provider_number_id text,
  phone_e164 text not null unique,
  country text not null,
  plan text not null check (plan in ('sms', 'sms_calls')),
  status text not null default 'active' check (status in ('active', 'grace', 'released')),
  renews_at timestamptz not null,
  grace_until timestamptz,
  auto_renew boolean not null default true,
  forward_to text,
  browser_answer boolean not null default true,
  voicemail boolean not null default true,
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.numbers (user_id);
create index on public.numbers (status, renews_at);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  number_id uuid not null references public.numbers (id) on delete cascade,
  provider_message_id text unique,
  "from" text not null,
  body text not null,
  extracted_code text,
  received_at timestamptz not null default now()
);
create index on public.messages (number_id, received_at desc);

create table public.calls (
  id uuid primary key default gen_random_uuid(),
  number_id uuid not null references public.numbers (id) on delete cascade,
  provider_call_id text unique,
  direction text not null check (direction in ('inbound', 'outbound')),
  "from" text not null,
  "to" text not null,
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  duration_s integer not null default 0,
  result text not null default 'missed' check (result in ('answered', 'missed', 'voicemail', 'outgoing', 'ringing')),
  route text check (route in ('browser', 'forward', 'voicemail', 'outbound')),
  charged_kobo bigint not null default 0,
  recording_path text,
  transcript text,
  deleted_at timestamptz
);
create index on public.calls (number_id, started_at desc);

-- Per-user Telnyx WebRTC credential (the JWT itself is short-lived and never stored).
create table public.telnyx_credentials (
  user_id uuid primary key references auth.users (id) on delete cascade,
  credential_id text not null,
  sip_username text not null,
  created_at timestamptz not null default now()
);

-- ───────────────────────── API keys ─────────────────────────
create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  hashed_key text not null unique,
  last4 text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

-- ───────────────────────── Ops ─────────────────────────
create table public.provider_logs (
  id bigint generated always as identity primary key,
  provider text not null,
  action text not null,
  ref text,
  status integer,
  body jsonb,
  created_at timestamptz not null default now()
);
create index on public.provider_logs (ref);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);

/** Returns true if this hit is allowed. Fixed window. */
create or replace function public.rate_limit_hit(p_key text, p_window_seconds integer, p_max integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into rate_limits (key, window_start, hits) values (p_key, v_start, 1)
  on conflict (key, window_start) do update set hits = rate_limits.hits + 1
  returning hits into v_hits;
  delete from rate_limits where window_start < now() - interval '1 day';
  return v_hits <= p_max;
end;
$$;
revoke all on function public.rate_limit_hit from public, anon, authenticated;
grant execute on function public.rate_limit_hit to service_role;

-- ───────────────────────── New user bootstrap ─────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into profiles (id, full_name, phone)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
          new.raw_user_meta_data ->> 'phone');
  insert into wallets (user_id) values (new.id) on conflict do nothing;
  insert into notification_prefs (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ───────────────────────── Row Level Security ─────────────────────────
alter table public.profiles enable row level security;
alter table public.admins enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.payment_accounts enable row level security;
alter table public.payments enable row level security;
alter table public.settings enable row level security;
alter table public.price_list enable row level security;
alter table public.monthly_plans enable row level security;
alter table public.otp_orders enable row level security;
alter table public.numbers enable row level security;
alter table public.messages enable row level security;
alter table public.calls enable row level security;
alter table public.telnyx_credentials enable row level security;
alter table public.api_keys enable row level security;
alter table public.provider_logs enable row level security;
alter table public.rate_limits enable row level security;

create policy "own profile: read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile: update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own admin row: read" on public.admins for select to authenticated using (user_id = (select auth.uid()));

create policy "own prefs: read" on public.notification_prefs for select to authenticated using (user_id = (select auth.uid()));
create policy "own prefs: update" on public.notification_prefs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own wallet: read" on public.wallets for select to authenticated using (user_id = (select auth.uid()));
create policy "own transactions: read" on public.wallet_transactions for select to authenticated using (user_id = (select auth.uid()));
create policy "own payment account: read" on public.payment_accounts for select to authenticated using (user_id = (select auth.uid()));
create policy "own payments: read" on public.payments for select to authenticated using (user_id = (select auth.uid()));

-- Public catalogue: readable by everyone, only active rows.
create policy "catalogue: read" on public.price_list for select to anon, authenticated using (active);
create policy "plans: read" on public.monthly_plans for select to anon, authenticated using (active);
-- settings: no policies → service role only.

create policy "own otp orders: read" on public.otp_orders for select to authenticated using (user_id = (select auth.uid()));

create policy "own numbers: read" on public.numbers for select to authenticated using (user_id = (select auth.uid()));
create policy "own numbers: update settings" on public.numbers for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- Users may only change these columns; everything else goes through the server.
revoke update on public.numbers from authenticated;
grant update (auto_renew, forward_to, browser_answer, voicemail) on public.numbers to authenticated;
revoke update on public.profiles from authenticated;
grant update (full_name, phone, country) on public.profiles to authenticated;

create policy "own messages: read" on public.messages for select to authenticated
  using (exists (select 1 from public.numbers n where n.id = number_id and n.user_id = (select auth.uid())));
create policy "own calls: read" on public.calls for select to authenticated
  using (exists (select 1 from public.numbers n where n.id = number_id and n.user_id = (select auth.uid())));

create policy "own api keys: read" on public.api_keys for select to authenticated using (user_id = (select auth.uid()));
-- telnyx_credentials, provider_logs, rate_limits: service role only.

-- ───────────────────────── Realtime ─────────────────────────
alter publication supabase_realtime add table public.messages, public.calls, public.otp_orders;

-- ───────────────────────── Storage: voicemail recordings ─────────────────────────
insert into storage.buckets (id, name, public) values ('recordings', 'recordings', false)
on conflict (id) do nothing;
-- Objects are stored as <user_id>/<call_id>.mp3; users read only their own folder.
create policy "own recordings: read" on storage.objects for select to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[1] = (select auth.uid())::text);
