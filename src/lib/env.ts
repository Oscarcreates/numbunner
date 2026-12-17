import "server-only";
import { z } from "zod";

/**
 * Server-only environment.
 *
 * Only the Supabase values are needed to start. Every provider key is checked
 * when the feature that uses it first runs, so the site works while you're
 * still signing up for providers. A missing key fails that feature with an
 * error naming the key, never silently.
 */
const required = z.string().min(1);
const later = z.string().optional();

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: required,
  SUPABASE_SERVICE_ROLE_KEY: required,
  RESEND_API_KEY: later,
  EMAIL_FROM: z.string().default("Numbunner <hello@numbunner.online>"),
  PAYSTACK_SECRET_KEY: later,
  TEXTVERIFIED_API_KEY: later,
  TEXTVERIFIED_API_USERNAME: later,
  FIVESIM_API_KEY: later,
  TELNYX_API_KEY: later,
  TELNYX_MESSAGING_PROFILE_ID: later,
  TELNYX_CALL_CONTROL_APP_ID: later,
  TELNYX_PUBLIC_KEY: later,
  CRON_SECRET: z.string().min(16, "CRON_SECRET must be at least 16 characters").optional(),
  APP_URL: z.url().default("https://numbunner.online"),
  // Truly optional: the app works without these.
  TELNYX_CREDENTIAL_CONNECTION_ID: z.string().optional(),
  TEXTVERIFIED_WEBHOOK_SECRET: z.string().optional(),
  ADMIN_ALERT_EMAIL: z.string().optional(),
  // Only needed once "enhanced push security" is turned on in the Expo dashboard.
  EXPO_ACCESS_TOKEN: z.string().optional(),
});

/** Keys that are optional at start-up but required by the code that reads them. */
const NEEDED_WHEN_USED = new Set([
  "RESEND_API_KEY",
  "PAYSTACK_SECRET_KEY",
  "TEXTVERIFIED_API_KEY",
  "TEXTVERIFIED_API_USERNAME",
  "FIVESIM_API_KEY",
  "TELNYX_API_KEY",
  "TELNYX_MESSAGING_PROFILE_ID",
  "TELNYX_CALL_CONTROL_APP_ID",
  "TELNYX_PUBLIC_KEY",
  "CRON_SECRET",
]);

type Parsed = z.infer<typeof schema>;
type NeededKey =
  | "RESEND_API_KEY" | "PAYSTACK_SECRET_KEY" | "TEXTVERIFIED_API_KEY" | "TEXTVERIFIED_API_USERNAME" | "FIVESIM_API_KEY"
  | "TELNYX_API_KEY" | "TELNYX_MESSAGING_PROFILE_ID" | "TELNYX_CALL_CONTROL_APP_ID" | "TELNYX_PUBLIC_KEY" | "CRON_SECRET";
/** What callers see: needed-when-used keys typed as present, because reading one that's missing throws. */
export type Env = Omit<Parsed, NeededKey> & Record<NeededKey, string>;

export class MissingEnvError extends Error {}

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  // Treat empty strings in .env files as "not set".
  const source = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Missing or invalid environment variables: ${problems}. Set them in .env.local (or Vercel) and restart.`);
  }
  cached = new Proxy(parsed.data as Env, {
    get(target, key: string) {
      const value = target[key as keyof Env];
      if (value === undefined && NEEDED_WHEN_USED.has(key)) {
        throw new MissingEnvError(`${key} isn’t set. Add it to .env.local (or Vercel) and restart the server.`);
      }
      return value;
    },
  });
  return cached;
}

/** Only the two values that are safe in the browser. */
export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
};
