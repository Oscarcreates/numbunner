-- Push tokens for the phone app (Expo push service). One row per device; a device that signs in
-- with another account moves to that account. Users can read their own; only server code writes.
-- Safe to run twice.

create table if not exists public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

drop policy if exists "own push tokens: read" on public.push_tokens;
create policy "own push tokens: read" on public.push_tokens for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.push_tokens from anon, authenticated;
grant select on public.push_tokens to authenticated;
grant all on public.push_tokens to service_role;
