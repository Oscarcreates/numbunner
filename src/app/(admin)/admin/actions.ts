"use server";

import { redirect } from "next/navigation";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { walletApply, InsufficientFundsError } from "@/lib/wallet";
import { parseNairaToKobo } from "@/lib/money";
import { logProvider } from "@/lib/log";
import { repriceAll } from "@/lib/pricing";
import { refundSale } from "@/lib/sales";
import { syncTextVerified } from "@/lib/textverified-sync";
import { syncFiveSim } from "@/lib/catalogue-sync";
import { textverifiedPrice, textverifiedServices, type TextVerifiedService } from "@/lib/providers/textverified";
import { MissingEnvError } from "@/lib/env";
import { emailForUser, emails } from "@/lib/email";
import { NO_MONTHLY_SMS, countryName } from "@/lib/catalog";

// ───────────── Helpers ─────────────

/** Where to go back to: a path under /admin taken from the form, never an outside URL. */
function backTo(form: FormData) {
  const raw = String(form.get("back") ?? "/admin");
  return raw.startsWith("/admin") && !raw.startsWith("//") ? raw : "/admin";
}

function finish(form: FormData, result: { msg?: string; err?: string }): never {
  const back = backTo(form);
  const [path, query = ""] = back.split("?");
  const params = new URLSearchParams(query);
  params.delete("msg");
  params.delete("err");
  if (result.msg) params.set("msg", result.msg);
  if (result.err) params.set("err", result.err);
  revalidatePath("/admin", "layout");
  redirect(`${path}?${params.toString()}`);
}

const percent = z.coerce.number().int().min(0).max(500);
const usd = z
  .string()
  .trim()
  .regex(/^\d{1,6}(\.\d{1,4})?$/, "Enter a dollar amount like 0.25");

async function audit(adminId: string, action: string, body: unknown) {
  await logProvider("admin", action, adminId, 200, body);
}

// ───────────── Pricing and profit ─────────────

export async function saveMarginsAction(form: FormData) {
  const me = await requireAdmin();
  const parsed = z
    .object({
      markup_percent: percent,
      monthly_markup_percent: percent,
      call_markup_percent: percent,
      fx_ngn_per_usd: z.coerce.number().int().min(1).max(100000),
      otp_window_minutes: z.coerce.number().int().min(5).max(60),
      discount_3m_percent: z.coerce.number().int().min(0).max(90),
      discount_12m_percent: z.coerce.number().int().min(0).max(90),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) finish(form, { err: "Check the numbers: percentages are whole numbers from 0 to 500." });

  // Call costs and prices are typed in naira and stored in kobo.
  const naira = (key: string) => {
    const raw = String(form.get(key) ?? "").trim();
    return raw === "" ? 0 : parseNairaToKobo(raw);
  };
  const callFields = {
    call_forward_cost_kobo_per_min: naira("call_forward_cost"),
    call_out_cost_kobo_per_min: naira("call_out_cost"),
    call_forward_kobo_per_min: naira("call_forward_price"),
    call_out_kobo_per_min: naira("call_out_price"),
    sms_out_cost_kobo_per_part: naira("sms_out_cost"),
    sms_out_kobo_per_part: naira("sms_out_price"),
  };
  if (Object.values(callFields).some((v) => v === null)) finish(form, { err: "Enter call and text costs and prices in naira, e.g. 45 or 45.50." });

  const usMode = z.enum(["0", "1", "2"]).catch("0").parse(String(form.get("sms_us_destinations") ?? "0"));
  const rows = Object.entries({ ...parsed.data!, ...callFields, sms_us_destinations: Number(usMode) }).map(([key, value]) => ({ key, value: String(value) }));
  const { error } = await admin().from("settings").upsert(rows);
  if (error) finish(form, { err: `Couldn’t save: ${error.message}` });
  const repriced = await repriceAll();
  await audit(me.id, "margins", { ...parsed.data, ...callFields, sms_us_destinations: Number(usMode), repriced });
  const changed = repriced.otp + repriced.plans + repriced.calls;
  finish(form, { msg: changed ? `Saved. ${changed} price${changed === 1 ? "" : "s"} updated to match your margins.` : "Saved. All prices already match your margins." });
}

export async function repriceNowAction(form: FormData) {
  const me = await requireAdmin();
  const r = await repriceAll();
  await audit(me.id, "reprice", r);
  const changed = r.otp + r.plans + r.calls;
  finish(form, { msg: changed ? `${changed} price${changed === 1 ? "" : "s"} updated.` : "All prices already match your margins." });
}

/** One Quick OTP row: cost, price (or follow the margin), on sale. */
export async function savePriceAction(form: FormData) {
  const me = await requireAdmin();
  const id = z.coerce.number().int().positive().parse(form.get("id"));
  const cost = usd.safeParse(form.get("cost"));
  if (!cost.success) finish(form, { err: "Enter the provider cost in dollars, e.g. 0.25." });
  const auto = form.get("auto") === "on";
  const patch: Record<string, unknown> = { cost_usd: cost.data, auto_price: auto, active: form.get("active") === "on", updated_at: new Date().toISOString() };
  if (!auto) {
    const price = parseNairaToKobo(String(form.get("price") ?? ""));
    if (!price) finish(form, { err: "Enter a price in naira, or tick “Follow margin”." });
    patch.price_kobo = price;
  }
  await admin().from("price_list").update(patch).eq("id", id);
  if (auto) await repriceAll();
  revalidateTag("catalogue", "max");
  await audit(me.id, "price", { id, ...patch });
  finish(form, { msg: "Price saved." });
}

export async function addPriceAction(form: FormData) {
  const me = await requireAdmin();
  const isTv = form.get("provider") === "textverified";
  const parsed = z
    .object({
      provider: z.enum(["textverified", "5sim"]),
      service: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{1,40}$/, "App code: lowercase letters, e.g. whatsapp"),
      country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Country: two letters, e.g. GB"),
      provider_service: z.string().trim().min(1, "Enter the provider’s app code.").max(60),
      provider_country: isTv ? z.string().trim().max(60).optional() : z.string().trim().min(1, "Enter the provider’s country code.").max(60),
      // TextVerified quotes its own price, so the cost can be left empty there.
      cost: isTv ? z.union([z.literal(""), usd]).optional() : usd,
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) finish(form, { err: parsed.error.issues[0]?.message ?? "Check the new price." });
  const p = parsed.data!;
  if (isTv && p.country !== "US") finish(form, { err: "TextVerified sells US numbers only. Use 5sim for other countries." });

  let cost = p.cost ? Number(p.cost) : null;
  let providerService = p.provider_service;
  let note = "";
  if (isTv) {
    const checked = await checkTextVerifiedService(p.provider_service);
    if ("err" in checked) finish(form, { err: checked.err });
    else {
      providerService = checked.serviceName;
      cost ??= checked.price;
      if (checked.noRefund) note = " TextVerified never refunds this app if no code arrives, so a customer refund comes out of your profit.";
    }
  }

  const { error } = await admin().from("price_list").insert({
    provider: p.provider,
    service: p.service,
    country: p.country,
    provider_service: providerService,
    provider_country: isTv ? "US" : p.provider_country,
    cost_usd: cost,
    price_kobo: 100, // replaced straight away by the margin
    auto_price: true,
    active: true,
  });
  if (error) finish(form, { err: error.code === "23505" ? "That app and country already has a price. Edit it in the table." : `Couldn’t add it: ${error.message}` });
  await repriceAll();
  await audit(me.id, "add-price", { ...p, provider_service: providerService, cost });
  finish(form, { msg: `Added. Its price follows your Quick OTP margin.${note}` });
}

/** Look up a TextVerified app code and today’s price. Returns a message instead of throwing. */
async function checkTextVerifiedService(code: string) {
  try {
    // test_* names are TextVerified’s free mock apps: never listed, but they price and sell.
    const list = code.startsWith("test_") ? [{ serviceName: code, description: null }] : await textverifiedServices();
    const svc: TextVerifiedService | undefined = list.find((x) => x.serviceName.toLowerCase() === code.toLowerCase());
    if (!svc) return { err: `TextVerified doesn’t list “${code}”. Pick a code from the list, or use servicenotlisted.` };
    const price = await textverifiedPrice(svc.serviceName);
    return { serviceName: svc.serviceName, price, noRefund: svc.refundability === "neverRefundable" };
  } catch (e) {
    if (e instanceof MissingEnvError) return { err: e.message };
    return { err: "TextVerified didn’t answer. Check its keys in Vercel, then try again." };
  }
}

/** Pull today’s TextVerified cost and stock for every US row, then re-price. */
export async function syncTextVerifiedAction(form: FormData) {
  const me = await requireAdmin();
  let result: Awaited<ReturnType<typeof syncTextVerified>> | null = null;
  let err = "";
  try {
    result = await syncTextVerified();
  } catch (e) {
    err = e instanceof MissingEnvError ? e.message : "TextVerified didn’t answer. Check its keys in Vercel, then try again.";
  }
  if (!result) finish(form, { err });
  const r = result!;
  const repriced = await repriceAll();
  await audit(me.id, "textverified-sync", { ...r, repriced });
  const parts = [`Updated ${r.updated} US price${r.updated === 1 ? "" : "s"} from TextVerified${r.inserted ? ` and added ${r.inserted} new app${r.inserted === 1 ? "" : "s"}` : ""}.`];
  if (r.pending) parts.push(`${r.pending} more new app${r.pending === 1 ? " is" : "s are"} priced in the next runs.`);
  if (r.unknown.length) parts.push(`Taken off sale because TextVerified doesn’t list them: ${r.unknown.join(", ")}.`);
  if (r.failed.length) parts.push(`Couldn’t get a price for: ${r.failed.slice(0, 20).join(", ")}${r.failed.length > 20 ? ` and ${r.failed.length - 20} more` : ""}.`);
  if (r.noRefund.length) parts.push(`Never refunded by TextVerified: ${r.noRefund.join(", ")}.`);
  finish(form, r.unknown.length || r.failed.length ? { err: parts.join(" ") } : { msg: parts.join(" ") });
}

/** Every 5sim app and country in stock, straight away instead of waiting for the next 10-minute sync. */
export async function syncFiveSimAction(form: FormData) {
  const me = await requireAdmin();
  let result: Awaited<ReturnType<typeof syncFiveSim>> | null = null;
  let err = "";
  try {
    result = await syncFiveSim();
  } catch (e) {
    err = e instanceof Error && /catalogue_|function/.test(e.message)
      ? "Run supabase/migrations/20261217000000_catalogue.sql in the Supabase SQL Editor first."
      : "5sim didn’t answer. Try again in a minute.";
  }
  if (!result) finish(form, { err });
  const r = result!;
  const repriced = await repriceAll();
  await audit(me.id, "5sim-sync", { ...r, repriced });
  finish(form, {
    msg: `5sim synced: ${r.updated.toLocaleString("en-NG")} prices updated, ${r.inserted.toLocaleString("en-NG")} new app and country pairs added, ${r.outOfStock.toLocaleString("en-NG")} marked out of stock.`,
  });
}

/** One monthly plan: cost, price (or follow the margin), stock, on sale. */
export async function savePlanAction(form: FormData) {
  const me = await requireAdmin();
  const country = z.string().regex(/^[A-Z]{2}$/).parse(form.get("country"));
  const plan = z.enum(["sms", "sms_calls"]).parse(form.get("plan"));
  const rawCost = String(form.get("cost") ?? "").trim();
  const cost = rawCost === "" ? null : usd.safeParse(rawCost);
  if (cost && !cost.success) finish(form, { err: "Enter the monthly cost in dollars, e.g. 1.00, or leave it empty." });
  const stock = z.coerce.number().int().min(0).max(100000).safeParse(form.get("stock"));
  if (!stock.success) finish(form, { err: "Stock must be a whole number." });
  const auto = form.get("auto") === "on" && cost !== null;
  const patch: Record<string, unknown> = { cost_usd: cost ? cost.data : null, auto_price: auto, stock: stock.data, active: form.get("active") === "on" };
  if (!auto) {
    const price = parseNairaToKobo(String(form.get("price") ?? ""));
    if (!price) finish(form, { err: "Enter a price in naira, or add a cost and tick “Follow margin”." });
    patch.price_kobo = price;
  }
  await admin().from("monthly_plans").update(patch).eq("country", country).eq("plan", plan);
  if (auto) await repriceAll();
  revalidateTag("catalogue", "max");
  await audit(me.id, "plan", { country, plan, ...patch });
  finish(form, { msg: "Plan saved." });
}

export async function addPlanAction(form: FormData) {
  const me = await requireAdmin();
  const parsed = z
    .object({
      country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Country: two letters, e.g. GB"),
      country_name: z.string().trim().max(60).optional(),
      plan: z.enum(["sms", "sms_calls"]),
      cost: usd,
      stock: z.coerce.number().int().min(0).max(100000),
      active: z.enum(["0", "1"]).default("1"),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) finish(form, { err: parsed.error.issues[0]?.message ?? "Check the new plan." });
  const p = parsed.data!;
  if (NO_MONTHLY_SMS[p.country]) finish(form, { err: NO_MONTHLY_SMS[p.country] });
  const { error } = await admin().from("monthly_plans").insert({
    country: p.country,
    country_name: p.country_name || countryName(p.country),
    plan: p.plan,
    cost_usd: p.cost,
    price_kobo: 100, // replaced straight away by the margin
    auto_price: true,
    stock: p.stock,
    active: p.active === "1",
  });
  if (error) finish(form, { err: error.code === "23505" ? "That country already has this plan. Edit it in the table." : `Couldn’t add it: ${error.message}` });
  await repriceAll();
  await audit(me.id, "add-plan", p);
  finish(form, {
    msg: p.active === "1"
      ? "Plan added. Its price follows your monthly number margin."
      : "Plan added but not on sale. Check its price in the table, then tick On sale and save.",
  });
}

// ───────────── Quick OTP reports ─────────────

/** Refund a reported order. Same reference as the automatic refund, so it can never pay twice. */
export async function refundOrderAction(form: FormData) {
  const me = await requireAdmin();
  const id = z.uuid().parse(form.get("id"));
  const db = admin();
  const { data: order } = await db.from("otp_orders").select("id, user_id, price_kobo, service").eq("id", id).maybeSingle<{ id: string; user_id: string; price_kobo: number; service: string }>();
  if (!order) finish(form, { err: "Order not found." });
  const r = await walletApply(order!.user_id, Number(order!.price_kobo), "refund", `otp-refund:${id}`, `Refund for Quick OTP (${order!.service})`, "Wallet");
  await db.from("otp_orders").update({ status: "refunded" }).eq("id", id);
  await refundSale(`otp:${id}`);
  await audit(me.id, "refund", { id, applied: r.applied });
  finish(form, { msg: r.applied ? "Refunded to the user’s wallet." : "This order was already refunded." });
}

export async function dismissReportAction(form: FormData) {
  const me = await requireAdmin();
  const id = z.uuid().parse(form.get("id"));
  await admin().from("otp_orders").update({ reported_at: null }).eq("id", id);
  await audit(me.id, "dismiss-report", { id });
  finish(form, { msg: "Report closed without a refund." });
}

// ───────────── Users ─────────────

/** Manual wallet correction. The reference is minted when the form renders, so a double submit applies once. */
export async function adjustWalletAction(form: FormData) {
  const me = await requireAdmin();
  const parsed = z
    .object({
      userId: z.uuid(),
      ref: z.string().regex(/^[0-9a-f]{32}$/),
      direction: z.enum(["credit", "debit"]),
      amount: z.string(),
      note: z.string().trim().min(4).max(140),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) finish(form, { err: "Enter an amount and a reason of at least 4 characters." });
  const { userId, ref, direction, amount, note } = parsed.data!;
  const kobo = parseNairaToKobo(amount);
  if (!kobo || kobo <= 0) finish(form, { err: "Enter an amount in naira." });
  try {
    await walletApply(userId, direction === "credit" ? kobo! : -kobo!, "adjustment", `adjust:${ref}`, note, "Adjustment by Numbunner");
  } catch (e) {
    if (e instanceof InsufficientFundsError) finish(form, { err: "That would take the wallet below ₦0." });
    throw e;
  }
  await audit(me.id, "adjust", { userId, direction, kobo, note });
  finish(form, { msg: "Wallet updated." });
}

export async function setAdminAction(form: FormData) {
  const me = await requireAdmin();
  const userId = z.uuid().parse(form.get("userId"));
  const make = form.get("make") === "1";
  if (!make && userId === me.id) finish(form, { err: "You can’t remove your own admin access." });
  const db = admin();
  if (make) await db.from("admins").upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
  else await db.from("admins").delete().eq("user_id", userId);
  await audit(me.id, make ? "grant-admin" : "revoke-admin", { userId });
  finish(form, { msg: make ? "They’re now an admin." : "Admin access removed." });
}

// ───────────── Referral payouts ─────────────

/** You've sent the money from your bank: record it. Only an open request can be marked. */
export async function markPayoutPaidAction(form: FormData) {
  const me = await requireAdmin();
  const parsed = z
    .object({ id: z.uuid(), bank_reference: z.string().trim().max(80).optional() })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) finish(form, { err: "Check the payout." });
  const p = parsed.data!;
  const { data, error } = await admin()
    .from("payouts")
    .update({ status: "paid", bank_reference: p.bank_reference || null, decided_at: new Date().toISOString(), decided_by: me.id })
    .eq("id", p.id)
    .eq("status", "requested")
    .select("user_id, amount_kobo")
    .maybeSingle();
  if (error || !data) finish(form, { err: "That withdrawal isn’t waiting any more. Reload the page." });
  await audit(me.id, "payout-paid", { id: p.id, bank_reference: p.bank_reference ?? null });
  const to = await emailForUser(data!.user_id as string);
  if (to) await emails.payoutPaid(to, Number(data!.amount_kobo));
  finish(form, { msg: "Marked as paid. We’ve emailed them." });
}

/** Turn a request down. The amount goes back to their balance, and they see your reason. */
export async function rejectPayoutAction(form: FormData) {
  const me = await requireAdmin();
  const parsed = z
    .object({ id: z.uuid(), note: z.string().trim().min(3, "Say why, so they can fix it.").max(200) })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) finish(form, { err: parsed.error.issues[0]?.message ?? "Check the reason." });
  const p = parsed.data!;
  const { data, error } = await admin()
    .from("payouts")
    .update({ status: "rejected", admin_note: p.note, decided_at: new Date().toISOString(), decided_by: me.id })
    .eq("id", p.id)
    .eq("status", "requested")
    .select("id")
    .maybeSingle();
  if (error || !data) finish(form, { err: "That withdrawal isn’t waiting any more. Reload the page." });
  await audit(me.id, "payout-rejected", p);
  finish(form, { msg: "Withdrawal turned down. The amount is back in their balance." });
}
