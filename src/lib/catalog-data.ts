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

export type OtpApp = { slug: string; label: string | null; from_kobo: number; countries: number; stock: number };
export type OtpCountry = { country: string; price_kobo: number; stock: number };

/** Every app on sale (in stock somewhere), most stock first. One row per app. */
export async function getOtpApps(): Promise<OtpApp[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalogue");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const { data, error } = await anon().rpc("otp_apps");
  if (!error && Array.isArray(data)) {
    return (data as OtpApp[]).map((a) => ({ ...a, from_kobo: Number(a.from_kobo), countries: Number(a.countries), stock: Number(a.stock) }));
  }
  // Until the catalogue migration has run there's no otp_apps(); the catalogue is still small then, so add it up here.
  const { data: rows } = await anon().from("price_list").select("service, price_kobo, stock").eq("active", true).gt("stock", 0).range(0, 999);
  const m = new Map<string, OtpApp>();
  for (const r of rows ?? []) {
    const a = m.get(r.service) ?? { slug: r.service, label: null, from_kobo: Infinity, countries: 0, stock: 0 };
    a.from_kobo = Math.min(a.from_kobo, Number(r.price_kobo));
    a.countries += 1;
    a.stock += Number(r.stock);
    m.set(r.service, a);
  }
  return [...m.values()].sort((x, y) => y.stock - x.stock);
}

/** Countries one app is sold in, with price and stock. */
export async function getOtpCountries(service: string): Promise<OtpCountry[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalogue");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !/^[a-z0-9_-]{1,40}$/.test(service)) return [];
  const { data, error } = await anon()
    .from("price_list")
    .select("country, price_kobo, stock")
    .eq("service", service)
    .eq("active", true)
    .range(0, 999);
  if (error) return [];
  return (data ?? []).map((r) => ({ country: r.country as string, price_kobo: Number(r.price_kobo), stock: Number(r.stock) }));
}

/** Quick OTP rows for one app or one country (the public API). */
export async function getOtpPrices(filter: { service?: string; country?: string }): Promise<PriceRow[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalogue");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  let q = anon().from("price_list").select("*").eq("active", true);
  if (filter.service) q = q.eq("service", filter.service);
  if (filter.country) q = q.eq("country", filter.country);
  const { data, error } = await q.range(0, 999);
  if (error) return [];
  return (data ?? []) as PriceRow[];
}

export async function cheapestOtpKobo() {
  const apps = await getOtpApps();
  const prices = apps.map((a) => a.from_kobo).filter((n) => n > 0);
  return prices.length ? Math.min(...prices) : null;
}
