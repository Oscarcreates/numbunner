-- Admin: profit margins, a sales ledger with cost, and reporting functions.
-- Run after 20261215000000_grants.sql. Safe to run twice.

-- ───────────────────────── Pricing from cost ─────────────────────────
-- auto_price = true: price is recalculated from cost × exchange rate × profit margin.
-- Editing a price by hand in /admin sets it to false ("custom price").
alter table public.price_list add column if not exists auto_price boolean not null default true;
alter table public.monthly_plans add column if not exists cost_usd numeric(10, 4);
alter table public.monthly_plans add column if not exists auto_price boolean not null default true;

insert into public.settings (key, value) values
  ('monthly_markup_percent', '35'),
  ('call_markup_percent', '35'),
  ('call_forward_cost_kobo_per_min', '0'),  -- what Telnyx charges you; 0 = not set
  ('call_out_cost_kobo_per_min', '0')
on conflict (key) do nothing;

-- ───────────────────────── Sales ledger ─────────────────────────
-- One row per thing sold, with what it cost us, so profit can be reported over time.
-- Written by server code only. cost_kobo null = cost unknown (not counted as profit).
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,          -- same reference as the wallet charge
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('otp', 'number', 'renewal', 'call')),
  description text not null,
  revenue_kobo bigint not null check (revenue_kobo >= 0),
  cost_kobo bigint check (cost_kobo >= 0),
  refunded_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists sales_created_idx on public.sales (created_at desc);
create index if not exists sales_user_idx on public.sales (user_id, created_at desc);
alter table public.sales enable row level security;   -- no policies: users never read it
grant all on public.sales to service_role;

-- Backfill from what already happened.
insert into public.sales (reference, user_id, kind, description, revenue_kobo, cost_kobo, created_at)
select
  'otp:' || o.id, o.user_id, 'otp', 'Quick OTP: ' || o.service || ', ' || o.country, o.price_kobo,
  case when o.cost_usd is null then null
       else round(o.cost_usd * 100 * coalesce((select value::numeric from public.settings where key = 'fx_ngn_per_usd'), 1650))::bigint end,
  coalesce(o.received_at, o.created_at)
from public.otp_orders o
where o.status = 'received'
on conflict (reference) do nothing;

insert into public.sales (reference, user_id, kind, description, revenue_kobo, cost_kobo, created_at, refunded_at)
select
  t.reference, t.user_id,
  case when t.reference like 'number:%' then 'number' when t.reference like 'renew:%' then 'renewal' else 'call' end,
  t.description, -t.amount_kobo, null, t.created_at,
  (select r.created_at from public.wallet_transactions r where r.reference = 'number-refund:' || substr(t.reference, 8))
from public.wallet_transactions t
where t.type = 'charge' and t.status = 'done'
  and (t.reference like 'number:%' or t.reference like 'renew:%' or t.reference like 'call:%')
on conflict (reference) do nothing;

-- ───────────────────────── Reporting functions ─────────────────────────
-- security definer + execute only for service_role: called from /admin server code.

create or replace function public.admin_overview(p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with s as (
    select * from sales where created_at >= p_from and created_at < p_to and refunded_at is null
  )
  select jsonb_build_object(
    'revenue', (select coalesce(sum(revenue_kobo), 0) from s),
    'cost', (select coalesce(sum(cost_kobo), 0) from s),
    'sales', (select count(*) from s),
    'buyers', (select count(distinct user_id) from s),
    'unknown_cost_sales', (select count(*) from s where cost_kobo is null),
    'unknown_cost_revenue', (select coalesce(sum(revenue_kobo), 0) from s where cost_kobo is null),
    'by_kind', (
      select coalesce(jsonb_agg(k order by k.revenue desc), '[]'::jsonb) from (
        select kind, count(*) as sales, sum(revenue_kobo) as revenue,
               coalesce(sum(cost_kobo), 0) as cost, count(*) filter (where cost_kobo is null) as unknown
        from s group by kind
      ) k
    ),
    'refunds', (select coalesce(sum(amount_kobo), 0) from wallet_transactions
                where type = 'refund' and created_at >= p_from and created_at < p_to),
    'topups', (select coalesce(sum(amount_kobo), 0) from wallet_transactions
               where type = 'topup' and status = 'done' and created_at >= p_from and created_at < p_to),
    'topups_count', (select count(*) from wallet_transactions
                     where type = 'topup' and status = 'done' and created_at >= p_from and created_at < p_to),
    'signups', (select count(*) from profiles where created_at >= p_from and created_at < p_to),
    'users_total', (select count(*) from profiles),
    'wallet_total', (select coalesce(sum(balance_kobo), 0) from wallets),
    'numbers_active', (select count(*) from numbers where status = 'active'),
    'numbers_grace', (select count(*) from numbers where status = 'grace'),
    'numbers_new', (select count(*) from numbers where created_at >= p_from and created_at < p_to),
    'otp_orders', (select count(*) from otp_orders where created_at >= p_from and created_at < p_to),
    'otp_received', (select count(*) from otp_orders where status = 'received' and created_at >= p_from and created_at < p_to),
    'otp_waiting', (select count(*) from otp_orders where status = 'waiting'),
    'open_reports', (select count(*) from otp_orders where reported_at is not null and status <> 'refunded'),
    'top_otp', (
      select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select service, country, count(*) as sales, sum(price_kobo) as revenue
        from otp_orders
        where status = 'received' and created_at >= p_from and created_at < p_to
        group by service, country
        order by count(*) desc, sum(price_kobo) desc
        limit 8
      ) t
    )
  );
$$;

-- Revenue, cost and signups per day / week / month, in Lagos time, with empty buckets filled.
create or replace function public.admin_series(p_from timestamptz, p_to timestamptz, p_bucket text)
returns table (bucket text, revenue bigint, cost bigint, sales bigint, signups bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'bad bucket %', p_bucket;
  end if;
  return query
  with b as (
    select generate_series(
      date_trunc(p_bucket, p_from at time zone 'Africa/Lagos'),
      date_trunc(p_bucket, (p_to - interval '1 second') at time zone 'Africa/Lagos'),
      ('1 ' || p_bucket)::interval
    ) as t
  ),
  s as (
    select date_trunc(p_bucket, created_at at time zone 'Africa/Lagos') as t,
           sum(revenue_kobo)::bigint as revenue, coalesce(sum(cost_kobo), 0)::bigint as cost, count(*)::bigint as n
    from sales
    where refunded_at is null and created_at >= p_from and created_at < p_to
    group by 1
  ),
  u as (
    select date_trunc(p_bucket, created_at at time zone 'Africa/Lagos') as t, count(*)::bigint as n
    from profiles
    where created_at >= p_from and created_at < p_to
    group by 1
  )
  select to_char(b.t, 'YYYY-MM-DD'), coalesce(s.revenue, 0)::bigint, coalesce(s.cost, 0)::bigint,
         coalesce(s.n, 0)::bigint, coalesce(u.n, 0)::bigint
  from b
  left join s on s.t = b.t
  left join u on u.t = b.t
  order by b.t;
end;
$$;

-- Every signup with email (from auth.users), balance, numbers and spend. Search is a plain substring.
create or replace function public.admin_users(p_search text, p_limit int, p_offset int)
returns table (
  id uuid, email text, full_name text, phone text, created_at timestamptz, last_sign_in_at timestamptz,
  balance_kobo bigint, active_numbers bigint, spent_kobo bigint, is_admin boolean, total bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id, u.email::text, p.full_name, p.phone, p.created_at, u.last_sign_in_at,
    coalesce(w.balance_kobo, 0)::bigint,
    (select count(*) from numbers n where n.user_id = p.id and n.status <> 'released')::bigint,
    (select coalesce(sum(s.revenue_kobo), 0) from sales s where s.user_id = p.id and s.refunded_at is null)::bigint,
    exists (select 1 from admins a where a.user_id = p.id),
    count(*) over ()
  from profiles p
  join auth.users u on u.id = p.id
  left join wallets w on w.user_id = p.id
  where coalesce(p_search, '') = ''
     or u.email ilike '%' || p_search || '%'
     or p.full_name ilike '%' || p_search || '%'
     or coalesce(p.phone, '') ilike '%' || p_search || '%'
  order by p.created_at desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
$$;

-- Scheduled job history (pg_cron) and the HTTP replies they got (pg_net). Empty if not installed.
create or replace function public.admin_cron_runs()
returns table (jobname text, status text, start_time timestamptz, message text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
  select j.jobname::text, d.status::text, d.start_time, left(d.return_message, 200)::text
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
  order by d.start_time desc
  limit 30;
exception when others then
  return;
end;
$$;

create or replace function public.admin_cron_http()
returns table (created timestamptz, status_code int, timed_out boolean, error text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
  select r.created, r.status_code, r.timed_out, left(r.error_msg, 200)::text
  from net._http_response r
  order by r.created desc
  limit 20;
exception when others then
  return;
end;
$$;

revoke all on function public.admin_overview, public.admin_series, public.admin_users,
  public.admin_cron_runs, public.admin_cron_http from public, anon, authenticated;
grant execute on function public.admin_overview, public.admin_series, public.admin_users,
  public.admin_cron_runs, public.admin_cron_http to service_role;
