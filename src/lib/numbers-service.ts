import "server-only";
import { revalidateTag } from "next/cache";
import { awardReferral } from "@/lib/referrals";
import { NO_MONTHLY_SMS } from "@/lib/catalog";
import { admin } from "@/lib/supabase/admin";
import { walletApply, InsufficientFundsError, getBalance } from "@/lib/wallet";
import { getSettings, monthlyTotal } from "@/lib/settings";
import { orderNumber, releaseNumber, findPhoneNumberId } from "@/lib/providers/telnyx";
import { emails, emailForUser } from "@/lib/email";
import { countryName } from "@/lib/catalog";
import { formatPhone } from "@/lib/format";
import type { MonthlyPlan, NumberRow } from "@/lib/types";
import { recordSale } from "@/lib/sales";
import { planCostKobo } from "@/lib/pricing";

async function recordRenewal(n: NumberRow, plan: MonthlyPlan) {
  await recordSale({
    reference: `renew:${n.id}:${n.renews_at}`,
    userId: n.user_id,
    kind: "renewal",
    description: `${countryName(n.country)} number renewal, ${formatPhone(n.phone_e164)}`,
    revenueKobo: Number(plan.price_kobo),
    costKobo: planCostKobo(plan, await getSettings()),
  });
}

export type NumberPurchase = { country: string; plan: "sms" | "sms_calls"; phone: string; months: 1 | 3 | 12 };

export async function planPrice(country: string, plan: "sms" | "sms_calls") {
  const { data } = await admin().from("monthly_plans").select("*").eq("country", country).eq("plan", plan).eq("active", true).maybeSingle();
  return data as MonthlyPlan | null;
}

export async function quoteNumber(p: Pick<NumberPurchase, "country" | "plan" | "months">) {
  if (NO_MONTHLY_SMS[p.country]) return null; // can’t receive SMS: never sold
  const plan = await planPrice(p.country, p.plan);
  if (!plan) return null;
  return { plan, ...monthlyTotal(plan.price_kobo, p.months, await getSettings()) };
}

function addMonths(from: Date, months: number) {
  const d = new Date(from);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

/**
 * Buy a monthly number paid from the wallet. `reference` makes it idempotent,
 * so a webhook retry after a card payment can't buy twice.
 */
export async function buyNumber(userId: string, p: NumberPurchase, reference: string) {
  const quote = await quoteNumber(p);
  if (!quote) return { ok: false as const, error: "That plan isn’t available for this country." };
  const db = admin();

  const { data: existing } = await db.from("numbers").select("id").eq("phone_e164", p.phone).maybeSingle();
  if (existing) return { ok: false as const, error: "Someone else just took that number. Pick another one." };

  try {
    const charged = await walletApply(
      userId,
      -quote.total,
      "charge",
      `number:${reference}`,
      `${countryName(p.country)} number, ${p.plan === "sms" ? "SMS only" : "SMS and calls"}, ${p.months} month${p.months > 1 ? "s" : ""}`,
      "Wallet",
    );
    if (!charged.applied) {
      const { data: done } = await db.from("numbers").select("id").eq("phone_e164", p.phone).eq("user_id", userId).maybeSingle();
      if (done) return { ok: true as const, numberId: done.id as string, totalKobo: quote.total };
    }
  } catch (e) {
    if (e instanceof InsufficientFundsError) return { ok: false as const, error: "Your wallet balance is too low. Top up or pay by card." };
    throw e;
  }

  let order: Awaited<ReturnType<typeof orderNumber>>;
  try {
    order = await orderNumber(p.phone, userId);
  } catch (e) {
    console.error("[numbers] order failed", e);
    await walletApply(userId, quote.total, "refund", `number-refund:${reference}`, `Refund: ${formatPhone(p.phone)} couldn’t be ordered`, "Wallet");
    return { ok: false as const, error: "That number is no longer available. We’ve refunded your wallet. Pick another one." };
  }

  // Telnyx accepts orders in countries that need ID or address papers, then never switches the
  // number on. Refund, stop selling the country, and tell the admin.
  if (order.phone_numbers?.some((n) => n.requirements_met === false)) {
    console.error("[numbers] order needs documents", { country: p.country, order: order.id });
    await walletApply(userId, quote.total, "refund", `number-refund:${reference}`, `Refund: ${formatPhone(p.phone)} couldn’t be activated`, "Wallet");
    await db.from("monthly_plans").update({ active: false }).eq("country", p.country);
    try {
      revalidateTag("catalogue", "max");
    } catch {
      // outside a request (a script); the cache expires on its own
    }
    await emails
      .adminAlert(`${countryName(p.country)} numbers taken off sale`, [
        `Telnyx needs ID or address documents before it will switch on ${countryName(p.country)} numbers, so the order for ${formatPhone(p.phone)} was refunded.`,
        `Every ${countryName(p.country)} plan is now off sale. Telnyx order: ${order.id}.`,
      ])
      .catch(() => {});
    return { ok: false as const, error: `${countryName(p.country)} numbers can’t be switched on right now. We’ve refunded your wallet. Pick another country.` };
  }

  const { data: row, error } = await db
    .from("numbers")
    .insert({
      user_id: userId,
      phone_e164: p.phone,
      country: p.country,
      plan: p.plan,
      renews_at: addMonths(new Date(), p.months).toISOString(),
      status: "active",
    })
    .select("id")
    .single();
  if (error) throw new Error(`numbers insert failed: ${error.message}`);
  const monthCost = planCostKobo(quote.plan, await getSettings());
  await recordSale({
    reference: `number:${reference}`,
    userId,
    kind: "number",
    description: `${countryName(p.country)} number, ${p.plan === "sms" ? "SMS only" : "SMS and calls"}, ${p.months} month${p.months > 1 ? "s" : ""}`,
    revenueKobo: quote.total,
    costKobo: monthCost === null ? null : monthCost * p.months,
  });
  // A referred user's first monthly number earns their referrer a reward (once per person).
  await awardReferral(userId, `number:${reference}`);
  return { ok: true as const, numberId: row.id as string, totalKobo: quote.total };
}

/** Manual "Renew for 1 month" from the dashboard. */
export async function renewNow(userId: string, numberId: string) {
  const db = admin();
  const { data } = await db.from("numbers").select("*").eq("id", numberId).eq("user_id", userId).maybeSingle();
  const n = data as NumberRow | null;
  if (!n || n.status === "released") return { ok: false as const, error: "This number can’t be renewed." };
  const plan = await planPrice(n.country, n.plan);
  if (!plan) return { ok: false as const, error: "This plan is no longer sold." };
  const base = new Date(Math.max(Date.now(), new Date(n.renews_at).getTime()));
  try {
    await walletApply(userId, -plan.price_kobo, "charge", `renew:${n.id}:${n.renews_at}`, `${countryName(n.country)} number renewal, ${formatPhone(n.phone_e164)}`, "Wallet");
  } catch (e) {
    if (e instanceof InsufficientFundsError) return { ok: false as const, error: "Your wallet balance is too low. Top up first." };
    throw e;
  }
  await db.from("numbers").update({ renews_at: addMonths(base, 1).toISOString(), status: "active", grace_until: null, reminder_sent_at: null }).eq("id", n.id);
  await recordRenewal(n, plan);
  return { ok: true as const };
}

/** Daily cron: reminders 3 days ahead, renewals, 3-day grace, then release. */
export async function runRenewals() {
  const db = admin();
  const now = Date.now();
  const stats = { reminded: 0, renewed: 0, grace: 0, released: 0, resolved: 0 };

  // Resolve Telnyx phone-number ids for numbers ordered since the last run.
  const { data: unresolved } = await db.from("numbers").select("id, phone_e164").is("provider_number_id", null).neq("status", "released").limit(100);
  for (const n of unresolved ?? []) {
    const id = await findPhoneNumberId(n.phone_e164).catch(() => null);
    if (id) {
      await db.from("numbers").update({ provider_number_id: id }).eq("id", n.id);
      stats.resolved++;
    }
  }

  const { data: rows } = await db.from("numbers").select("*").neq("status", "released").limit(1000);
  for (const n of (rows ?? []) as (NumberRow & { reminder_sent_at: string | null })[]) {
    const renewsAt = new Date(n.renews_at).getTime();
    const plan = await planPrice(n.country, n.plan);
    const price = plan?.price_kobo ?? 0;
    const to = await emailForUser(n.user_id);

    if (n.status === "active" && renewsAt - now <= 3 * 86400_000 && renewsAt > now && !n.reminder_sent_at) {
      const { data: prefs } = await db.from("notification_prefs").select("renewal_reminders").eq("user_id", n.user_id).maybeSingle();
      if (to && prefs?.renewal_reminders !== false) await emails.renewalReminder(to, n.phone_e164, n.renews_at, price, await getBalance(n.user_id));
      await db.from("numbers").update({ reminder_sent_at: new Date().toISOString() }).eq("id", n.id);
      stats.reminded++;
      continue;
    }
    if (renewsAt > now) continue;

    if (n.auto_renew && plan) {
      try {
        await walletApply(n.user_id, -price, "charge", `renew:${n.id}:${n.renews_at}`, `${countryName(n.country)} number renewal, ${formatPhone(n.phone_e164)}`, "Wallet");
        await db.from("numbers").update({ renews_at: addMonths(new Date(renewsAt), 1).toISOString(), status: "active", grace_until: null, reminder_sent_at: null }).eq("id", n.id);
        await recordRenewal(n, plan);
        stats.renewed++;
        continue;
      } catch (e) {
        if (!(e instanceof InsufficientFundsError)) throw e;
      }
    }

    if (n.status === "active") {
      const graceUntil = new Date(now + 3 * 86400_000).toISOString();
      await db.from("numbers").update({ status: "grace", grace_until: graceUntil }).eq("id", n.id);
      if (to) await emails.renewalFailed(to, n.phone_e164, price, graceUntil);
      stats.grace++;
    } else if (n.status === "grace" && n.grace_until && new Date(n.grace_until).getTime() <= now) {
      if (n.provider_number_id) await releaseNumber(n.provider_number_id).catch((e) => console.error("[release]", e));
      await db.from("numbers").update({ status: "released" }).eq("id", n.id);
      if (to) await emails.numberReleased(to, n.phone_e164);
      stats.released++;
    }
  }
  return stats;
}
