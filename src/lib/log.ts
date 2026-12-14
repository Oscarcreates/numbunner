import "server-only";
import { admin } from "@/lib/supabase/admin";

const SECRET_KEYS = /(token|secret|password|authorization|api[_-]?key|sip_password)/i;

function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SECRET_KEYS.test(k) ? "[redacted]" : scrub(v)]),
    );
  }
  return value;
}

/** Keep provider responses (minus secrets) for dispute handling. Never throws. */
export async function logProvider(provider: string, action: string, ref: string | null, status: number, body: unknown) {
  try {
    await admin().from("provider_logs").insert({ provider, action, ref, status, body: scrub(body) as object });
  } catch (e) {
    console.error("[provider-log]", e);
  }
}
