import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import type { MonthlyPlan, PriceRow } from "@/lib/types";
import { NO_MONTHLY_SMS } from "@/lib/catalog";
import type { Database } from "@/lib/supabase/db";

/** Anonymous client for the public catalogue: no cookies, so results can be cached. */
function anon() {
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
}

export type CountryRow = { country: string; name: string; stock: number; sms: number | null; smsCalls: number | null; sort: number };

export async function getMonthlyCountries(): Promise<CountryRow[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalogue");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const { data, error } = await anon().from("monthly_plans").select("*").eq("active", true);
  if (error) return [];
  const byCountry = new Map<string, CountryRow>();
  for (const p of (data ?? []) as MonthlyPlan[]) {
    if (NO_MONTHLY_SMS[p.country]) continue;
    const row = byCountry.get(p.country) ?? { country: p.country, name: p.country_name, stock: 0, sms: null, smsCalls: null, sort: p.sort };
    row.stock = Math.max(row.stock, p.stock);
    if (p.plan === "sms") row.sms = p.price_kobo;
    else row.smsCalls = p.price_kobo;
    byCountry.set(p.country, row);
  }
  return [...byCountry.values()].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
}

export async function getOtpPrices(): Promise<PriceRow[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalogue");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const { data, error } = await anon().from("price_list").select("*").eq("active", true);
  if (error) return [];
  return (data ?? []) as PriceRow[];
}

export async function cheapestOtpKobo() {
  const prices = await getOtpPrices();
  return prices.length ? Math.min(...prices.map((p) => p.price_kobo)) : null;
}
