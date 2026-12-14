import "server-only";
import { admin } from "@/lib/supabase/admin";

/** Fixed-window limiter backed by Postgres. Fails open only if the database is unreachable. */
export async function allow(key: string, max: number, windowSeconds: number) {
  const { data, error } = await admin().rpc("rate_limit_hit", {
    p_key: key,
    p_window_seconds: windowSeconds,
    p_max: max,
  });
  if (error) {
    console.error("[ratelimit]", error.message);
    return true;
  }
  return data === true;
}
