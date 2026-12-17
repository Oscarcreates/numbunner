import "server-only";
import { admin } from "@/lib/supabase/admin";

export type Settings = {
  fx_ngn_per_usd: number;
  markup_percent: number;
  otp_window_minutes: number;
  call_forward_kobo_per_min: number;
  call_out_kobo_per_min: number;
  discount_3m_percent: number;
  discount_12m_percent: number;
  monthly_markup_percent: number;
  call_markup_percent: number;
  call_forward_cost_kobo_per_min: number;
  call_out_cost_kobo_per_min: number;
  sms_out_kobo_per_part: number;
  sms_out_cost_kobo_per_part: number;
  /** Texts to US numbers: 0 off, 1 admins only (delivery test), 2 everyone. */
  sms_us_destinations: number;
};

const DEFAULTS: Settings = {
  fx_ngn_per_usd: 1650,
  markup_percent: 35,
  otp_window_minutes: 20,
  call_forward_kobo_per_min: 4500,
  call_out_kobo_per_min: 3800,
  discount_3m_percent: 10,
  discount_12m_percent: 20,
  monthly_markup_percent: 35,
  call_markup_percent: 35,
  call_forward_cost_kobo_per_min: 0,
  call_out_cost_kobo_per_min: 0,
  sms_out_kobo_per_part: 4000,
  sms_out_cost_kobo_per_part: 0,
  sms_us_destinations: 0,
};

export async function getSettings(): Promise<Settings> {
  const { data } = await admin().from("settings").select("key, value");
  const out = { ...DEFAULTS };
  for (const row of data ?? []) {
    if (row.key in out) (out as Record<string, number>)[row.key] = Number(row.value);
  }
  return out;
}

/** Monthly price × months, minus the length discount. Integer kobo throughout. */
export function monthlyTotal(priceKobo: number, months: 1 | 3 | 12, s: Pick<Settings, "discount_3m_percent" | "discount_12m_percent">) {
  const subtotal = priceKobo * months;
  const pct = months === 3 ? s.discount_3m_percent : months === 12 ? s.discount_12m_percent : 0;
  const discount = Math.floor((subtotal * pct) / 100 / 100) * 100; // whole naira
  return { subtotal, discount, total: subtotal - discount, pct };
}
