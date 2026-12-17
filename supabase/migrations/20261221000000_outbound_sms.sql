-- Sending texts from Canadian monthly numbers.
-- Outbound texts live in public.messages next to inbound ones, so the inbox shows both.
-- Run in the Supabase SQL editor.

alter table public.messages
  add column if not exists direction text not null default 'inbound' check (direction in ('inbound', 'outbound')),
  add column if not exists "to" text,
  add column if not exists status text check (status in ('sending', 'sent', 'delivered', 'failed')),
  add column if not exists parts int check (parts between 1 and 10),
  add column if not exists price_kobo bigint check (price_kobo >= 0),
  add column if not exists error text,
  add column if not exists user_id uuid references auth.users (id) on delete set null;

-- Outbound sends per person per day (rate limits and the daily cap).
create index if not exists messages_outbound_user_idx on public.messages (user_id, received_at desc) where direction = 'outbound';

-- Default price per text part, in kobo (₦40). Change it on the admin pricing page.
insert into public.settings (key, value) values ('sms_out_kobo_per_part', '4000') on conflict (key) do nothing;
