-- Follow-up emails after sign-up, for people who haven't bought anything yet.
-- Run in the Supabase SQL editor. The last statement starts the every-5-minutes job,
-- so the first emails go out within 5 minutes of running this.

-- People can turn these emails off (settings page, or the link in each email).
alter table public.notification_prefs
  add column if not exists tips boolean not null default true;

-- One row per follow-up per person, so nobody gets the same email twice.
-- status: sending (claimed, being sent), sent, failed, skipped (a later step was due instead).
create table if not exists public.followups (
  user_id uuid not null references auth.users (id) on delete cascade,
  step text not null check (step ~ '^[a-z0-9-]{2,40}$'),
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed', 'skipped')),
  created_at timestamptz not null default now(),
  primary key (user_id, step)
);
create index if not exists followups_created_at_idx on public.followups (created_at desc);

-- Server only: RLS on, no policies, no grants to signed-in users.
alter table public.followups enable row level security;
revoke all on public.followups from anon, authenticated;
grant all on public.followups to service_role;

-- Every 5 minutes. Needs public.call_cron from supabase/cron.sql.
select cron.schedule('numbunner-followups', '*/5 * * * *', $$select public.call_cron('/api/cron/followups')$$);
