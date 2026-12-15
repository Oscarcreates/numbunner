-- Referrals: every user gets a link; when someone they referred buys their first monthly
-- number, the referrer earns a cash reward they can withdraw to a Nigerian bank account.
-- Money is integer kobo. Rewards and payouts are a separate ledger from the wallet.
-- Safe to run twice.

-- ───────────── Codes on profiles ─────────────
alter table public.profiles add column if not exists referral_code text;
alter table public.profiles add column if not exists referred_by uuid references auth.users (id) on delete set null;
create unique index if not exists profiles_referral_code_key on public.profiles (referral_code);
create index if not exists profiles_referred_by_idx on public.profiles (referred_by);

-- 7 characters, no look-alikes (no 0/o, 1/l/i). Codes are public, so they only need to be unique.
create or replace function public.new_referral_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..7 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from profiles where referral_code = code);
  end loop;
  return code;
end;
$$;

update public.profiles set referral_code = public.new_referral_code() where referral_code is null;

-- New users: a code of their own, and the referrer from the sign-up link (never themselves).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ref_code text := lower(nullif(trim(new.raw_user_meta_data ->> 'ref'), ''));
  referrer uuid;
begin
  if ref_code is not null then
    select id into referrer from profiles where referral_code = ref_code and id <> new.id;
  end if;
  insert into profiles (id, full_name, phone, referral_code, referred_by)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
          new.raw_user_meta_data ->> 'phone', public.new_referral_code(), referrer);
  insert into wallets (user_id) values (new.id) on conflict do nothing;
  insert into notification_prefs (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

-- ───────────── Rewards ─────────────
create table if not exists public.referral_rewards (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users (id) on delete cascade,
  referred_id uuid not null unique references auth.users (id) on delete cascade, -- one reward per person referred
  amount_kobo bigint not null check (amount_kobo > 0),
  reference text not null unique,                 -- the sale that earned it, e.g. number:<uuid>
  status text not null default 'earned' check (status in ('earned', 'reversed')),
  created_at timestamptz not null default now()
);
create index if not exists referral_rewards_referrer_idx on public.referral_rewards (referrer_id, created_at desc);

-- ───────────── Bank accounts and payouts ─────────────
create table if not exists public.payout_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  bank_code text not null,
  bank_name text not null,
  account_number text not null check (account_number ~ '^[0-9]{10}$'),
  account_name text not null,                     -- as Paystack resolved it
  updated_at timestamptz not null default now()
);

create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount_kobo bigint not null check (amount_kobo > 0),
  bank_code text not null,
  bank_name text not null,
  account_number text not null,
  account_name text not null,
  status text not null default 'requested' check (status in ('requested', 'paid', 'rejected')),
  admin_note text,
  bank_reference text,                            -- the transfer reference, when paid
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null
);
create index if not exists payouts_user_idx on public.payouts (user_id, created_at desc);
create index if not exists payouts_status_idx on public.payouts (status, created_at);
-- At most one open request per person.
create unique index if not exists payouts_one_open_idx on public.payouts (user_id) where status = 'requested';

-- ───────────── Access ─────────────
alter table public.referral_rewards enable row level security;
alter table public.payout_accounts enable row level security;
alter table public.payouts enable row level security;

drop policy if exists "own rewards: read" on public.referral_rewards;
create policy "own rewards: read" on public.referral_rewards for select to authenticated using (referrer_id = (select auth.uid()));
drop policy if exists "own payout account: read" on public.payout_accounts;
create policy "own payout account: read" on public.payout_accounts for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own payouts: read" on public.payouts;
create policy "own payouts: read" on public.payouts for select to authenticated using (user_id = (select auth.uid()));

-- Users only read; every write goes through server code with the service role.
revoke all on public.referral_rewards, public.payout_accounts, public.payouts from anon, authenticated;
grant select on public.referral_rewards, public.payout_accounts, public.payouts to authenticated;
grant all on public.referral_rewards, public.payout_accounts, public.payouts to service_role;

-- ───────────── Functions ─────────────

-- Earned minus everything requested or paid out. Rejected payouts and reversed rewards don't count.
create or replace function public.referral_available(p_user uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select sum(amount_kobo) from referral_rewards where referrer_id = p_user and status = 'earned'), 0)
       - coalesce((select sum(amount_kobo) from payouts where user_id = p_user and status in ('requested', 'paid')), 0)
$$;

-- Called after a referred user's monthly number purchase succeeds. Pays once per referred person.
-- Returns the referrer's id when a reward was created, otherwise null.
create or replace function public.referral_award(p_referred uuid, p_amount bigint, p_reference text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  referrer uuid;
  created uuid;
begin
  select referred_by into referrer from profiles where id = p_referred;
  if referrer is null or referrer = p_referred then
    return null;
  end if;
  insert into referral_rewards (referrer_id, referred_id, amount_kobo, reference)
  values (referrer, p_referred, p_amount, p_reference)
  on conflict do nothing
  returning referrer_id into created;
  return created;
end;
$$;

-- A refunded purchase takes its reward back (balance can go negative if it was already paid out).
create or replace function public.referral_reverse(p_reference text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update referral_rewards set status = 'reversed' where reference = p_reference and status = 'earned';
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Ask to withdraw the whole available balance to the saved bank account.
-- Locked per user so two clicks can't both pass the balance check.
create or replace function public.request_payout(p_user uuid, p_min bigint)
returns table (payout_id uuid, amount_kobo bigint, error text)
language plpgsql
security definer
set search_path = public
as $$
declare
  available bigint;
  acct payout_accounts%rowtype;
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('payout:' || p_user::text));
  if exists (select 1 from payouts p where p.user_id = p_user and p.status = 'requested') then
    return query select null::uuid, 0::bigint, 'open_request'::text;
    return;
  end if;
  select * into acct from payout_accounts where user_id = p_user;
  if not found then
    return query select null::uuid, 0::bigint, 'no_account'::text;
    return;
  end if;
  available := referral_available(p_user);
  if available < p_min then
    return query select null::uuid, available, 'below_minimum'::text;
    return;
  end if;
  insert into payouts (user_id, amount_kobo, bank_code, bank_name, account_number, account_name)
  values (p_user, available, acct.bank_code, acct.bank_name, acct.account_number, acct.account_name)
  returning id into new_id;
  return query select new_id, available, null::text;
end;
$$;

-- The signed-in user's referred friends: first name and last initial only, when they joined,
-- and whether they've earned the referrer a reward.
create or replace function public.my_referrals()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(r order by r.joined_at desc), '[]'::jsonb)
    from (
      select trim(split_part(p.full_name, ' ', 1) || ' ' ||
                  coalesce(nullif(left(split_part(p.full_name, ' ', 2), 1), '') || '.', '')) as name,
             p.created_at as joined_at,
             rw.status as reward_status,
             rw.amount_kobo as reward_kobo,
             rw.created_at as rewarded_at
        from profiles p
        left join referral_rewards rw on rw.referred_id = p.id
       where p.referred_by = (select auth.uid())
       order by p.created_at desc
       limit 500
    ) r
$$;

-- Admin: referral totals per referrer, for the payouts page.
create or replace function public.admin_referrers(p_limit integer default 50)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(t order by t.earned_kobo desc, t.signups desc), '[]'::jsonb)
    from (
      select p.id as user_id, p.full_name, p.referral_code,
             (select count(*) from profiles x where x.referred_by = p.id) as signups,
             (select count(*) from referral_rewards r where r.referrer_id = p.id and r.status = 'earned') as buyers,
             coalesce((select sum(amount_kobo) from referral_rewards r where r.referrer_id = p.id and r.status = 'earned'), 0) as earned_kobo,
             coalesce((select sum(amount_kobo) from payouts o where o.user_id = p.id and o.status = 'paid'), 0) as paid_kobo,
             referral_available(p.id) as available_kobo
        from profiles p
       where exists (select 1 from profiles x where x.referred_by = p.id)
       order by 5 desc, 4 desc
       limit p_limit
    ) t
$$;

revoke all on function public.new_referral_code() from public, anon, authenticated;
revoke all on function public.referral_available(uuid) from public, anon, authenticated;
revoke all on function public.referral_award(uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.referral_reverse(text) from public, anon, authenticated;
revoke all on function public.request_payout(uuid, bigint) from public, anon, authenticated;
revoke all on function public.admin_referrers(integer) from public, anon, authenticated;
revoke all on function public.my_referrals() from public, anon;
grant execute on function public.new_referral_code() to service_role;
grant execute on function public.referral_available(uuid) to service_role;
grant execute on function public.referral_award(uuid, bigint, text) to service_role;
grant execute on function public.referral_reverse(text) to service_role;
grant execute on function public.request_payout(uuid, bigint) to service_role;
grant execute on function public.admin_referrers(integer) to service_role;
grant execute on function public.my_referrals() to authenticated;
