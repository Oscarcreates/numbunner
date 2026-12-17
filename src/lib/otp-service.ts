import "server-only";
import crypto from "node:crypto";
import { admin } from "@/lib/supabase/admin";
import { walletApply, InsufficientFundsError } from "@/lib/wallet";
import { getSettings } from "@/lib/settings";
import { extractCode } from "@/lib/codes";
import { emails, emailForUser } from "@/lib/email";
import { serviceName, countryName } from "@/lib/catalog";
import { recordSale } from "@/lib/sales";
import { costKoboFromUsd } from "@/lib/pricing";
import { providerFor, OutOfStockError } from "@/lib/providers/otp";
import { pushToUser } from "@/lib/push";
import { formatNaira } from "@/lib/money";
import { spaceCode } from "@/lib/format";
import type { OtpOrder, PriceRow } from "@/lib/types";

export type BuyResult = { ok: true; orderId: string } | { ok: false; error: string };

const POLL_EVERY_MS = 5000;
const MAX_SWAPS = 3;

async function priceRow(service: string, country: string) {
  const { data } = await admin()
    .from("price_list")
    .select("*")
    .eq("service", service)
    .eq("country", country)
    .eq("active", true)
    .maybeSingle();
  return data as PriceRow | null;
}

/** Max we let the provider charge: our cost plus 25% headroom for small price moves. */
function maxUsd(row: PriceRow) {
  return Math.round(Number(row.cost_usd) * 125) / 100;
}

/**
 * Quick OTP purchase:
 * 1. charge the wallet (reference otp:<orderId>), 2. buy at the provider,
 * 3. if the provider fails, refund straight away (reference otp-refund:<orderId>).
 */
export async function buyOtp(userId: string, service: string, country: string): Promise<BuyResult> {
  const row = await priceRow(service, country);
  if (!row) return { ok: false, error: "That app and country isn’t available right now. Pick another country." };

  const settings = await getSettings();
  const id = crypto.randomUUID();
  const db = admin();
  const expires = new Date(Date.now() + settings.otp_window_minutes * 60_000).toISOString();

  const { error: insertError } = await db.from("otp_orders").insert({
    id,
    user_id: userId,
    provider: row.provider,
    service,
    country,
    price_kobo: row.price_kobo,
    cost_usd: row.cost_usd,
    expires_at: expires,
    status: "waiting",
  });
  if (insertError) return { ok: false, error: "We couldn’t start your order. Please try again." };

  try {
    await walletApply(userId, -row.price_kobo, "charge", `otp:${id}`, `Quick OTP: ${serviceName(service)}, ${country}`, "Wallet");
  } catch (e) {
    await db.from("otp_orders").delete().eq("id", id);
    if (e instanceof InsufficientFundsError) {
      return { ok: false, error: "Your wallet balance is too low. Top up or pay by card." };
    }
    throw e;
  }

  try {
    const bought = await providerFor(row.provider).buy({
      providerService: row.provider_service,
      providerCountry: row.provider_country,
      maxPriceUsd: maxUsd(row),
      idempotencyKey: id,
    });
    await db
      .from("otp_orders")
      .update({ provider_order_id: bought.orderId, phone_e164: bought.phoneE164, cost_usd: bought.costUsd })
      .eq("id", id);
    return { ok: true, orderId: id };
  } catch (e) {
    console.error("[otp] provider buy failed", e);
    await walletApply(userId, row.price_kobo, "refund", `otp-refund:${id}`, `Refund: ${serviceName(service)} number unavailable`, "Wallet");
    await db.from("otp_orders").update({ status: "refunded" }).eq("id", id);
    return {
      ok: false,
      error:
        e instanceof OutOfStockError
          ? "No numbers are free for that country right now. We’ve refunded your wallet. Try another country."
          : "The number provider didn’t respond. We’ve refunded your wallet. Please try again.",
    };
  }
}

/**
 * Refund an order that got no code. Safe to call twice: the reference makes it idempotent.
 * `notify` sends a phone notification; off when the user cancelled in the app themselves.
 */
async function refund(order: OtpOrder, { notify = false }: { notify?: boolean } = {}) {
  const status = "refunded";
  const db = admin();
  const { data: claimed } = await db
    .from("otp_orders")
    .update({ status })
    .eq("id", order.id)
    .eq("status", "waiting")
    .select("id")
    .maybeSingle();
  if (!claimed) return false;
  await walletApply(order.user_id, order.price_kobo, "refund", `otp-refund:${order.id}`, `Refund: no SMS within ${Math.round((new Date(order.expires_at).getTime() - new Date(order.created_at).getTime()) / 60000)} minutes`, "Wallet");
  const to = await emailForUser(order.user_id);
  if (to) await emails.otpRefund(to, serviceName(order.service), order.price_kobo);
  if (notify) {
    await pushToUser(order.user_id, {
      title: `No ${serviceName(order.service)} code arrived`,
      body: `${formatNaira(order.price_kobo)} is back in your wallet. Trying another country usually works.`,
      url: `/otp/order/${order.id}`,
      channel: "account",
    });
  }
  return true;
}

/**
 * Bring an order up to date. Polls the provider at most every 5s while waiting,
 * and expires + refunds after expires_at. Called by the status API and by cron.
 */
export async function syncOtp(order: OtpOrder): Promise<OtpOrder> {
  if (order.status !== "waiting" || !order.provider_order_id) {
    if (order.status === "waiting" && new Date(order.expires_at).getTime() < Date.now()) await refund(order, { notify: true });
    return reload(order.id);
  }
  const db = admin();
  const provider = providerFor(order.provider);
  const due = !order.last_polled_at || Date.now() - new Date(order.last_polled_at).getTime() >= POLL_EVERY_MS;

  if (due) {
    await db.from("otp_orders").update({ last_polled_at: new Date().toISOString() }).eq("id", order.id);
    try {
      const r = await provider.check(order.provider_order_id);
      if (r.state === "received") {
        await markReceived(order.id, r.text, r.code);
        return reload(order.id);
      }
    } catch (e) {
      console.error("[otp] check failed", order.id, e);
    }
  }

  if (new Date(order.expires_at).getTime() <= Date.now()) {
    const cancelled = await provider.cancel(order.provider_order_id).catch(() => false);
    if (cancelled) {
      await refund(order, { notify: true });
    } else {
      // The provider refused to cancel: usually means an SMS just landed. Check once more.
      const r = await provider.check(order.provider_order_id).catch(() => null);
      if (r?.state === "received") await markReceived(order.id, r.text, r.code);
      else await refund(order, { notify: true });
    }
  }
  return reload(order.id);
}

export async function markReceived(orderId: string, text: string, providerCode: string | null) {
  const code = extractCode(text) ?? providerCode;
  const { data } = await admin()
    .from("otp_orders")
    .update({ status: "received", code, full_message: text, received_at: new Date().toISOString() })
    .eq("id", orderId)
    .eq("status", "waiting")
    .select("*")
    .maybeSingle();
  // A code arrived, so this is a sale. Only the call that moved it out of "waiting" records it.
  if (data) {
    const o = data as unknown as OtpOrder;
    const s = await getSettings();
    await recordSale({
      reference: `otp:${o.id}`,
      userId: o.user_id,
      kind: "otp",
      description: `Quick OTP: ${serviceName(o.service)}, ${countryName(o.country)}`,
      revenueKobo: Number(o.price_kobo),
      costKobo: costKoboFromUsd(o.cost_usd, s.fx_ngn_per_usd),
    });
    // The code reaches the phone even when the app is closed. The title carries the code so it can be read off the lock screen.
    const app = serviceName(o.service);
    await pushToUser(o.user_id, {
      title: o.code ? `${app} code: ${spaceCode(o.code)}` : `Your ${app} message has arrived`,
      body: o.full_message ?? "Open the app to read it.",
      url: `/otp/order/${o.id}`,
    });
  }
}

async function reload(id: string) {
  const { data } = await admin().from("otp_orders").select("*").eq("id", id).single();
  return data as unknown as OtpOrder;
}

async function ownOrder(userId: string, orderId: string) {
  const { data } = await admin().from("otp_orders").select("*").eq("id", orderId).eq("user_id", userId).maybeSingle();
  return data as OtpOrder | null;
}

/** "Cancel and refund" while waiting. */
export async function cancelOtp(userId: string, orderId: string) {
  const order = await ownOrder(userId, orderId);
  if (!order || order.status !== "waiting") return { ok: false as const, error: "This order can’t be cancelled any more." };
  if (order.provider_order_id) {
    const cancelled = await providerFor(order.provider).cancel(order.provider_order_id);
    if (!cancelled) {
      const synced = await syncOtp(order);
      if (synced.status === "received") return { ok: false as const, error: "Your code just arrived, so this order can’t be cancelled." };
      return { ok: false as const, error: "We couldn’t cancel at the provider just now. Try again in a few seconds." };
    }
  }
  await refund(order);
  return { ok: true as const };
}

/** "Try a different number": cancel and rebuy at no extra charge. */
export async function swapOtp(userId: string, orderId: string) {
  const order = await ownOrder(userId, orderId);
  if (!order || order.status !== "waiting") return { ok: false as const, error: "This order isn’t waiting for a code." };
  if (order.swaps >= MAX_SWAPS) return { ok: false as const, error: `You can switch numbers ${MAX_SWAPS} times per order. Cancel for a refund instead.` };
  const provider = providerFor(order.provider);
  if (order.provider_order_id) {
    const cancelled = await provider.cancel(order.provider_order_id);
    if (!cancelled) return { ok: false as const, error: "We couldn’t release the current number. Try again in a few seconds." };
  }
  const row = await priceRow(order.service, order.country);
  if (!row) return { ok: false as const, error: "This country has no numbers left. Cancel for a refund instead." };
  try {
    const bought = await provider.buy({
      providerService: row.provider_service,
      providerCountry: row.provider_country,
      maxPriceUsd: maxUsd(row),
      idempotencyKey: `${order.id}-swap-${order.swaps + 1}`,
    });
    const settings = await getSettings();
    await admin()
      .from("otp_orders")
      .update({
        provider_order_id: bought.orderId,
        phone_e164: bought.phoneE164,
        cost_usd: bought.costUsd,
        swaps: order.swaps + 1,
        last_polled_at: null,
        expires_at: new Date(Date.now() + settings.otp_window_minutes * 60_000).toISOString(),
      })
      .eq("id", order.id);
    return { ok: true as const };
  } catch {
    await refund(order);
    return { ok: false as const, error: "No other number was free, so we refunded your wallet." };
  }
}

export async function reportOtp(userId: string, orderId: string, note: string) {
  const order = await ownOrder(userId, orderId);
  if (!order || order.status !== "received" || !order.received_at) return { ok: false as const, error: "You can only report an order that received a code." };
  if (Date.now() - new Date(order.received_at).getTime() > 20 * 60_000) {
    return { ok: false as const, error: "Reports must be made within 20 minutes of the code arriving." };
  }
  await admin().from("otp_orders").update({ reported_at: new Date().toISOString(), report_note: note.slice(0, 500) }).eq("id", order.id);
  await emails.adminAlert("Quick OTP reported", [`Order ${order.id}`, `Note: ${note.slice(0, 500).replace(/</g, "&lt;")}`]);
  return { ok: true as const };
}

/** Cron: expire and refund every waiting order past its deadline, even if the tab was closed. */
export async function expireDueOrders() {
  const { data } = await admin()
    .from("otp_orders")
    .select("*")
    .eq("status", "waiting")
    .order("expires_at", { ascending: true })
    .limit(200);
  let refunded = 0;
  let received = 0;
  for (const o of (data ?? []) as OtpOrder[]) {
    try {
      const after = await syncOtp(o);
      if (after.status === "refunded") refunded++;
      if (after.status === "received") received++;
    } catch (e) {
      console.error("[cron otp]", o.id, e);
    }
  }
  return { checked: data?.length ?? 0, refunded, received };
}
