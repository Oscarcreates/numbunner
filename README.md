# Numbunner

Foreign phone numbers for SMS codes and calls, paid in naira. Next.js (App Router) on Vercel, Supabase, Paystack, TextVerified, 5sim, Telnyx and Resend.

## Run locally

```bash
cp .env.example .env.local   # fill in the keys
npm install
npm run dev
```

Pages that read public prices render without keys (empty catalogue). Anything signed-in needs Supabase.

## Set up Supabase

1. In the SQL Editor, run each file in `supabase/migrations/` in name order, then `supabase/seed.sql` (sample prices):
   - `20261214000000_init.sql`: tables, wallet function, security rules
   - `20261215000000_grants.sql`: table access for the API (without it every query fails with "permission denied")
   - `20261216000000_admin.sql`: sales ledger, profit margins and admin reports
2. **Auth**
   - Enable email and password, email OTP and Google.
   - Set the Site URL to `APP_URL`.
   - Add `APP_URL/auth/callback` and `APP_URL/auth/confirm` to the redirect URLs.
   - Set SMTP to Resend: host `smtp.resend.com`, port 465, user `resend`, password = `RESEND_API_KEY`.
   - Email templates: link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=…` and include `{{ .Token }}` for six-digit codes.
3. Make yourself an admin: `insert into admins (user_id) values ('<your auth user id>');`
4. **Jobs**
   - Add two vault secrets, `cron_secret` (the same value as `CRON_SECRET`) and `app_url`.
   - Run `supabase/cron.sql`. It schedules:
     - `/api/cron/otp` every minute (expire and refund)
     - `/api/cron/balances` every 5 minutes (provider balances, low-balance alert, 5sim prices and stock)
     - `/api/cron/renewals` daily at 07:00 (reminders, auto-renew, release)

## Set up providers

| Provider | Setting | Value |
|---|---|---|
| Paystack | Webhook URL | `APP_URL/api/webhooks/paystack` |
| Paystack | Dedicated accounts | Must be enabled on the business (Wema Bank) |
| Telnyx | Messaging profile, inbound webhook | `APP_URL/api/webhooks/telnyx/messaging` |
| Telnyx | Call Control app webhook | `APP_URL/api/webhooks/telnyx/voice` |
| Telnyx | Credential connection | Its id goes in `TELNYX_CREDENTIAL_CONNECTION_ID` (browser calling) |
| TextVerified | Webhook (optional) | `https://www.numbunner.online/api/webhooks/textverified`, event `v2.sms.received` |

5sim has no webhooks. Its orders are polled by the order page (through our API, at most every 5 seconds) and by the per-minute job.

## Rules the code keeps

- **Money**
  - Money is integer kobo everywhere.
  - Balances change only through `wallet_apply(...)`, which is idempotent on `reference`.
  - Reference prefixes:
    - `paystack:<ref>`
    - `otp:<id>` and `otp-refund:<id>`
    - `number:<ref>` and `number-refund:<ref>`
    - `renew:<id>:<date>`
    - `call:<id>`
    - `adjust:<ref>`
  - A wallet is credited only by the Paystack webhook, or by the return page after it re-verifies the payment with Paystack's API.
- **Keys and signatures**
  - Secrets are read only in server code (`src/lib/env.ts`).
  - The browser polls `/api/...` and never a provider.
  - Every webhook verifies its signature over the raw body.
  - API keys are stored as SHA-256 hashes, and only the last 4 characters are shown.
- **Logging:** provider calls and webhooks are logged to `provider_logs`, with secrets removed.

## Public API

See `/help#api`. Use `Authorization: Bearer nm_live_…`, limited to 60 requests a minute per key.

## Check before launch

- 5sim reports prices in the currency of the account, which can be roubles or dollars. The 5-minute price sync treats `cost` as USD. If your 5sim account is in roubles, convert `cost` in `/api/cron/balances` first, or turn the sync off and set prices by hand in `/admin`.
- Telnyx `GET /balance` (used only for the low-balance alert) and the `/phone_numbers?filter[phone_number]` lookup weren't in the docs we checked. Confirm both against your account.
- TextVerified webhooks: check whether the signing key is the full `whsec_…` string, and that `reservationId` matches the verification id we store.
- TextVerified: US costs and stock come from its price and inventory checks (hourly, or **Refresh US costs** in /admin/pricing). Rows whose app code TextVerified doesn't list are taken off sale. To test without spending credit, add a US row with app code `test_success` (a code arrives at once) or `test_no_numbers` (out of stock), then remove it.
