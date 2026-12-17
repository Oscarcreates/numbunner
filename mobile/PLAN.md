# Numbunner mobile app: build plan

Decided with the owner on 2026-12-16: an Expo (React Native) store app for iPhone and Android;
wallet top-ups through Apple and Google in-app purchases, with app prices raised to cover the
store fee; incoming calls ring even when the app is closed, in version one. UI follows
[../UNVIBE.md](../UNVIBE.md). Admin stays on the website.

## Stack (versions checked 2026-12-16)

- Expo SDK 58 (React Native 0.88, React 19.3), Expo Router in `src/app/`, TypeScript.
- Development builds through EAS Build (no Xcode or Android SDK on the dev Mac; Expo Go can't run
  the calling or payment modules). `npx expo start --web` for quick screen previews only.
- Supabase auth with `detectSessionInUrl: false`, session encrypted at rest (AES key in
  SecureStore, ciphertext in AsyncStorage), auto-refresh tied to AppState.
- Fonts: Atkinson Hyperlegible Next and Martian Mono from `@expo-google-fonts`, same as the site.
- Payments: `expo-iap` (OpenIAP), consumable products, verified on our server:
  Apple App Store Server API (`@apple/app-store-server-library`), Google Play Developer API
  `purchases.products` (credit only when `purchaseState` is 0, then consume). Store
  notifications (Apple V2, Google RTDN) reverse refunded top-ups.
- Calling: `@telnyx/react-voice-commons-sdk` 1.3 (CallKit on iOS, full-screen call notification
  on Android, VoIP push). Needs our own Expo config plugin for its native pieces (MainActivity,
  FCM service, PushKit AppDelegate).
- Push for SMS codes: `expo-notifications`.

## The server: `/api/m/*`

The app never calls a provider. It calls our server with `Authorization: Bearer <Supabase access
token>`; each route verifies the token, applies the same zod checks and rate limits as the site,
and calls the same functions (`buyOtp`, `buyNumber`, `cancelOtp`, `swapOtp`, `renewNumber`…).
Money stays integer kobo; every credit is idempotent on the store transaction id.

- `GET  /api/m/me` balance, profile, numbers, recent orders
- `GET  /api/m/catalogue/apps|countries|prices`, `GET /api/m/numbers/available`
- `POST /api/m/otp`, `GET /api/m/otp/:id`, `POST /api/m/otp/:id/cancel|swap|report`
- `POST /api/m/numbers`, `POST /api/m/numbers/:id/renew`, `GET /api/m/numbers/:id/messages`
- `GET  /api/m/topups/products`, `POST /api/m/topups/apple|google` (verify then credit)
- `POST /api/m/push-token`, `POST /api/m/calls/token`
- `POST /api/webhooks/apple`, `POST /api/webhooks/google-play`

## App prices

- Top-ups are fixed packs set in each store (price points are the store's, not ours), for example
  ₦2,000 / ₦5,000 / ₦10,000 / ₦20,000 of credit. A setting `app_store_fee_percent` decides how
  much credit each pack gives, shown plainly before buying ("₦5,000 pack gives ₦4,250 credit").
- Credit bought in the app never expires (Apple 3.1.1). The app never mentions or links to paying
  on the website (Apple 3.1.1(a), Google Payments policy; no alternative billing in Nigeria).

## Calls

- Each user's phone logs in to Telnyx with a token from `/api/m/calls/token` plus its push token.
- Telnyx push credentials (iOS VoIP certificate, Android FCM service account) attached to the
  credential connection.
- Inbound: the voice webhook dials the user's credential; `pushWhenActive: true` on both web and
  phone so a connected browser doesn't swallow the call. Longer ring timeout for cold starts.
- Outbound: "Park outbound calls" on the credential connection so our server checks balance and
  sets the caller ID; never trust a caller number sent by the app.
- To verify with a real device: push fires on a Call Control transfer to the credential.

## Store review risks

- Apple 1.1.6 rejects apps that "enable anonymous … SMS/MMS messaging". Present Quick OTP and
  numbers as receiving codes and calls on a number you own, tied to a signed-in account; never as
  a way around other services' verification.
- No Paystack, no "cheaper on the web", anywhere in the app or its store listing.

## Order of work

1. Foundations: tokens, type, primitives, auth screens, tab shell. (done)
2. Server `/api/m/*` for reading and buying with the wallet; home, Quick OTP (done), numbers, inbox.
3. Push notifications for codes and texts. (code done; needs the setup below and a phone build to test)
4. In-app top-ups with server verification and refund notifications.
5. Calling: config plugin, token login, outbound via parking, inbound push and CallKit.
6. Store listings, privacy labels, review notes, TestFlight and Play internal testing.

## What the owner sets up

- Apple Developer Program ($99/year) and App Store Connect app; In-App Purchase key (.p8).
- Google Play Console ($25 once), service account with Play Developer API access, RTDN topic.
- Expo account (free tier is enough to start) for EAS Build.
- Firebase project for Android push; Apple VoIP Services certificate for call pushes.

## Notifications: how they work and what's needed

- The app registers an Expo push token with `POST /api/m/push-token` (removed on sign-out). Tokens live
  in `push_tokens` (migration `20261219000000_push_tokens.sql`).
- The server sends through Expo's push service (`src/lib/push.ts`) when:
  - a Quick OTP code arrives (title carries the code; tap opens the order),
  - a Quick OTP order expires with no code and is refunded (not when the user cancels in the app),
  - a text arrives on a monthly number (Telnyx webhook).
- Codes reach a closed app because the server keeps checking: the TextVerified webhook (instant) and
  `/api/cron/otp` every minute. If that cron isn't scheduled, alerts for closed apps only come from the webhook.
- The app asks for permission on the "waiting for your code" screen, never at launch.

Before the first phone build:

1. Run `supabase/migrations/20261219000000_push_tokens.sql` in the Supabase SQL Editor.
2. `cd mobile && npx eas init` (creates the Expo project and writes `extra.eas.projectId` into app.json).
3. Android: create a Firebase project, add the Android app `online.numbunner.app`, put
   `google-services.json` in `mobile/` and set `android.googleServicesFile`; upload the FCM V1 service
   account key in the Expo dashboard (Credentials).
4. iOS: on the first `eas build`, answer yes to setting up push notifications (it makes the APNs key).
5. Optional: turn on enhanced push security in the Expo dashboard and add `EXPO_ACCESS_TOKEN` in Vercel.
