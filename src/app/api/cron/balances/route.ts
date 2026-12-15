import { cronHandler } from "@/lib/cron";
import { admin } from "@/lib/supabase/admin";
import { textverified } from "@/lib/providers/textverified";
import { fivesim } from "@/lib/providers/fivesim";
import { balanceUsd as telnyxBalance } from "@/lib/providers/telnyx";
import { repriceAll } from "@/lib/pricing";
import { syncTextVerified, type TextVerifiedSync } from "@/lib/textverified-sync";
import { syncFiveSim } from "@/lib/catalogue-sync";
import { emails } from "@/lib/email";

/** Below this many USD at a provider, email the admin (at most once every 6 hours per provider). */
const LOW_USD: Record<string, number> = { textverified: 20, "5sim": 20, telnyx: 50 };

export const maxDuration = 300;

export const { GET, POST } = cronHandler(async () => {
  const db = admin();
  const balances: Record<string, number | null> = {};
  for (const [name, fn] of [
    ["textverified", () => textverified.balanceUsd()],
    ["5sim", () => fivesim.balanceUsd()],
    ["telnyx", telnyxBalance],
  ] as const) {
    try {
      balances[name] = await fn();
    } catch {
      balances[name] = null;
    }
  }
  await db.from("settings").upsert({ key: "provider_balances", value: JSON.stringify({ ...balances, at: new Date().toISOString() }) });

  const { data: alerted } = await db.from("settings").select("value").eq("key", "low_balance_alerted").maybeSingle<{ value: string }>();
  const last: Record<string, string> = alerted ? JSON.parse(alerted.value) : {};
  const low = Object.entries(balances).filter(([n, b]) => b !== null && b < LOW_USD[n] && Date.now() - new Date(last[n] ?? 0).getTime() > 6 * 3600_000);
  if (low.length) {
    await emails.adminAlert(
      "Provider balance is low",
      low.map(([n, b]) => `${n}: $${b!.toFixed(2)} (alert below $${LOW_USD[n]})`),
    );
    for (const [n] of low) last[n] = new Date().toISOString();
    await db.from("settings").upsert({ key: "low_balance_alerted", value: JSON.stringify(last) });
  }

  // Catalogue: 5sim's full list every 10 minutes (one download), and a batch of US
  // (TextVerified) apps every run. Prices that follow the margin are set as rows sync.
  let fivesimSync: Awaited<ReturnType<typeof syncFiveSim>> | { error: string } | null = null;
  if (new Date().getUTCMinutes() % 10 < 5) {
    fivesimSync = await syncFiveSim().catch((e: Error) => ({ error: e.message }));
  }
  let textverifiedSync: TextVerifiedSync | { error: string } | null = null;
  if (balances.textverified !== null) {
    textverifiedSync = await syncTextVerified().catch((e: Error) => ({ error: e.message }));
  }
  // Catch anything else that follows the margin (e.g. after an exchange-rate change).
  const repriced = await repriceAll();
  return { balances, alerted: low.map(([n]) => n), fivesim: fivesimSync, textverified: textverifiedSync, repriced };
});
