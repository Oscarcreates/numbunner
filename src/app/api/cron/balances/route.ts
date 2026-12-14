import { cronHandler } from "@/lib/cron";
import { admin } from "@/lib/supabase/admin";
import { textverified } from "@/lib/providers/textverified";
import { fivesim, fivesimPrice } from "@/lib/providers/fivesim";
import { balanceUsd as telnyxBalance } from "@/lib/providers/telnyx";
import { repriceAll } from "@/lib/pricing";
import { syncTextVerified, type TextVerifiedSync } from "@/lib/textverified-sync";
import { emails } from "@/lib/email";
import type { PriceRow } from "@/lib/types";

/** Below this many USD at a provider, email the admin (at most once every 6 hours per provider). */
const LOW_USD: Record<string, number> = { textverified: 20, "5sim": 20, telnyx: 50 };

export const maxDuration = 120;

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

  // Refresh TextVerified (US) and 5sim cost and stock, then re-price everything that follows
  // the margin (rows with a custom price keep it).
  let textverifiedSync: TextVerifiedSync | { error: string } | null = null;
  // Once an hour (this job runs every 5 minutes); the admin can also refresh on demand.
  if (balances.textverified !== null && new Date().getUTCMinutes() < 5) {
    textverifiedSync = await syncTextVerified().catch((e: Error) => ({ error: e.message }));
  }
  const { data: rows } = await db.from("price_list").select("*").eq("provider", "5sim");
  let refreshed = 0;
  for (const r of (rows ?? []) as PriceRow[]) {
    const p = await fivesimPrice(r.provider_country, r.provider_service).catch(() => null);
    if (!p) continue;
    // 5sim guest prices are in its account currency units; we store them as USD cost (see README).
    await db
      .from("price_list")
      .update({ stock: p.count, ...(p.count ? { cost_usd: p.cost } : {}), updated_at: new Date().toISOString() })
      .eq("id", r.id);
    refreshed++;
  }
  const repriced = await repriceAll();
  return { balances, alerted: low.map(([n]) => n), textverified: textverifiedSync, refreshed, repriced };
});
