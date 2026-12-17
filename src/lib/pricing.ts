import "server-only";
import { revalidateTag } from "next/cache";
import { admin } from "@/lib/supabase/admin";
import { getSettings, type Settings } from "@/lib/settings";
import type { MonthlyPlan, PriceRow } from "@/lib/types";

/**
 * Prices from cost. All maths is integer: USD costs (numeric(10,4)) become
 * 1/10000-dollar units, then kobo; prices round up to the next whole naira.
 */
export function usdUnits(usd: number | string): number {
  return Math.round(Number(usd) * 10000);
}

/** What a USD cost is in kobo at `fx` naira per dollar. */
export function costKoboFromUsd(usd: number | string | null | undefined, fx: number): number | null {
  if (usd === null || usd === undefined || usd === "" || !Number.isFinite(Number(usd))) return null;
  // 1 USD = fx naira = fx × 100 kobo, and 1 USD = 10000 units, so kobo = units × fx / 100.
  return Math.round((usdUnits(usd) * fx) / 100);
}

/** Cost plus `markupPercent` profit, rounded up to a whole naira. */
export function priceWithMarkup(costKobo: number, markupPercent: number): number {
  const withProfit = costKobo * (100 + markupPercent); // ×100 kobo-hundredths
  return Math.ceil(withProfit / 10000) * 100;
}

/** Profit as a share of the selling price, e.g. 35% markup → 26% of the price. */
export function marginOfPrice(markupPercent: number) {
  return Math.round((markupPercent / (100 + markupPercent)) * 100);
}

export function otpCostKobo(row: Pick<PriceRow, "cost_usd">, s: Pick<Settings, "fx_ngn_per_usd">) {
  return costKoboFromUsd(row.cost_usd, s.fx_ngn_per_usd);
}

export function planCostKobo(plan: Pick<MonthlyPlan, "cost_usd">, s: Pick<Settings, "fx_ngn_per_usd">) {
  return plan.cost_usd ? costKoboFromUsd(plan.cost_usd, s.fx_ngn_per_usd) : null;
}

/**
 * Recalculate every price set to follow the margin: Quick OTP rows, monthly plans
 * with a cost, and per-minute call prices when their cost is set.
 */
export async function repriceAll() {
  const db = admin();
  const s = await getSettings();
  const out = { otp: 0, plans: 0, calls: 0 };

  // Quick OTP: tens of thousands of rows, so re-priced in one SQL statement (same maths as above).
  const { data: otpChanged, error: otpErr } = await db.rpc("reprice_otp", { p_fx: s.fx_ngn_per_usd, p_markup: s.markup_percent });
  if (!otpErr) {
    out.otp = (otpChanged as number) ?? 0;
  } else {
    // Before the catalogue migration has run: the old row-by-row way (the catalogue is still small then).
    console.warn(`reprice_otp unavailable (${otpErr.message}); run supabase/migrations/20261217000000_catalogue.sql`);
    const { data: rows } = await db.from("price_list").select("*").eq("auto_price", true).range(0, 999);
    for (const r of (rows ?? []) as PriceRow[]) {
      const cost = otpCostKobo(r, s);
      if (!cost) continue;
      const price = priceWithMarkup(cost, s.markup_percent);
      if (price !== Number(r.price_kobo)) {
        await db.from("price_list").update({ price_kobo: price, updated_at: new Date().toISOString() }).eq("id", r.id);
        out.otp++;
      }
    }
  }

  const { data: plans } = await db.from("monthly_plans").select("*").eq("auto_price", true);
  for (const p of (plans ?? []) as MonthlyPlan[]) {
    const cost = planCostKobo(p, s);
    if (!cost) continue;
    const price = priceWithMarkup(cost, s.monthly_markup_percent);
    if (price !== Number(p.price_kobo)) {
      await db.from("monthly_plans").update({ price_kobo: price }).eq("country", p.country).eq("plan", p.plan);
      out.plans++;
    }
  }

  const callUpdates: { key: string; value: string }[] = [];
  if (s.call_forward_cost_kobo_per_min > 0) {
    callUpdates.push({ key: "call_forward_kobo_per_min", value: String(priceWithMarkup(s.call_forward_cost_kobo_per_min, s.call_markup_percent)) });
  }
  if (s.call_out_cost_kobo_per_min > 0) {
    callUpdates.push({ key: "call_out_kobo_per_min", value: String(priceWithMarkup(s.call_out_cost_kobo_per_min, s.call_markup_percent)) });
  }
  if (s.sms_out_cost_kobo_per_part > 0) {
    callUpdates.push({ key: "sms_out_kobo_per_part", value: String(priceWithMarkup(s.sms_out_cost_kobo_per_part, s.call_markup_percent)) });
  }
  if (callUpdates.length) {
    await db.from("settings").upsert(callUpdates);
    out.calls = callUpdates.length;
  }

  revalidateTag("catalogue", "max");
  return out;
}
