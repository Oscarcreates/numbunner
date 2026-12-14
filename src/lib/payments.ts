import "server-only";
import { admin } from "@/lib/supabase/admin";
import { walletApply } from "@/lib/wallet";
import { verifyTransaction, type Charge } from "@/lib/providers/paystack";
import { emails } from "@/lib/email";
import { buyNumber, type NumberPurchase } from "@/lib/numbers-service";
import { buyOtp } from "@/lib/otp-service";
import type { PaymentRow } from "@/lib/types";

function methodLabel(c: Charge) {
  if (c.channel === "dedicated_nuban") return c.authorization?.sender_bank ? `Transfer from ${c.authorization.sender_bank}` : "Bank transfer";
  if (c.channel === "card") return c.authorization?.last4 ? `Card ending ${c.authorization.last4}` : "Card";
  if (c.channel === "ussd") return "USSD";
  if (c.channel === "bank_transfer" || c.channel === "bank") return "Bank transfer";
  return c.channel;
}

/**
 * Credit a successful Paystack charge, once. Used by the webhook (primary) and
 * by the checkout return page, which re-verifies with Paystack's API first.
 */
export async function processCharge(charge: Charge) {
  if (charge.status !== "success" || charge.currency !== "NGN") return { handled: false, reason: "not a successful NGN charge" };
  const db = admin();

  // Transfers into a dedicated virtual account: find the user by customer code.
  if (charge.channel === "dedicated_nuban") {
    const { data: acct } = await db
      .from("payment_accounts")
      .select("user_id")
      .eq("paystack_customer_code", charge.customer.customer_code)
      .maybeSingle();
    if (!acct) return { handled: false, reason: "unknown customer" };
    const net = charge.amount - (charge.fees ?? 0);
    const r = await walletApply(acct.user_id, net, "topup", `paystack:${charge.reference}`, "Top up by bank transfer", methodLabel(charge));
    if (r.applied) await sendReceipt(acct.user_id, charge.customer.email, net, methodLabel(charge), r.balanceKobo);
    return { handled: true };
  }

  const { data: paymentData } = await db.from("payments").select("*").eq("reference", charge.reference).maybeSingle();
  let payment = paymentData as PaymentRow | null;
  if (!payment) payment = await recoverTopUp(charge);
  if (!payment) return { handled: false, reason: "unknown reference" };
  // The amount charged includes the fee we showed; the wallet gets the amount the user asked for.
  const credit = Number(payment.amount_kobo);
  const expectedCharge = Number((payment.payload as { charge_kobo?: number })?.charge_kobo ?? credit);
  if (charge.amount < expectedCharge) {
    await db.from("payments").update({ status: "failed" }).eq("reference", charge.reference);
    return { handled: false, reason: "amount mismatch" };
  }

  const r = await walletApply(payment.user_id, credit, "topup", `paystack:${charge.reference}`, charge.channel === "ussd" ? "Top up by USSD" : charge.channel === "card" ? "Top up by card" : "Top up by bank transfer", methodLabel(charge));
  if (payment.status === "pending") await db.from("payments").update({ status: "success" }).eq("reference", charge.reference);
  if (r.applied) await sendReceipt(payment.user_id, charge.customer.email, credit, methodLabel(charge), r.balanceKobo);

  // Purchases paid by card: the money is in the wallet now, so run the purchase from it.
  // Claim the payment first so a webhook retry can never buy twice.
  if (payment.purpose !== "topup") {
    const { data: claimed } = await db
      .from("payments")
      .update({ status: "fulfilled" })
      .eq("reference", charge.reference)
      .neq("status", "fulfilled")
      .select("payload")
      .maybeSingle();
    if (claimed) {
      const payload = claimed.payload as { number?: NumberPurchase; otp?: { service: string; country: string } };
      let result: { ok: boolean; numberId?: string; orderId?: string; error?: string } = { ok: false };
      if (payment.purpose === "number" && payload.number) result = await buyNumber(payment.user_id, payload.number, charge.reference);
      if (payment.purpose === "otp" && payload.otp) result = await buyOtp(payment.user_id, payload.otp.service, payload.otp.country);
      // If the purchase failed, the money stays in the wallet and the return page says so.
      await db.from("payments").update({ payload: { ...payload, result } }).eq("reference", charge.reference);
    }
  }
  return { handled: true };
}

async function sendReceipt(_userId: string, email: string, amount: number, method: string, balance: number) {
  if (email) await emails.topupReceipt(email, amount, method, balance);
}

/** Checkout return: verify with Paystack (never trust the redirect alone), then process idempotently. */
export async function settleReference(reference: string) {
  const charge = await verifyTransaction(reference);
  if (charge.status === "success") await processCharge(charge);
  else if (charge.status === "failed" || charge.status === "abandoned") {
    const { data: failed } = await admin()
      .from("payments")
      .update({ status: "failed" })
      .eq("reference", reference)
      .eq("status", "pending")
      .select("user_id, amount_kobo")
      .maybeSingle();
    // Record the failed attempt for the transactions list. It never touches the balance.
    if (failed) {
      await admin().from("wallet_transactions").insert({
        user_id: failed.user_id,
        type: "topup",
        amount_kobo: failed.amount_kobo,
        reference: `paystack-failed:${reference}`,
        description: charge.channel === "ussd" ? "Top up by USSD" : charge.channel === "card" ? "Top up by card" : "Top up",
        method: methodLabel(charge),
        status: "failed",
      });
    }
  }
  const { data } = await admin().from("payments").select("*").eq("reference", reference).maybeSingle();
  return { charge, payment: data as PaymentRow | null };
}

/**
 * A top-up whose `payments` row is missing (e.g. the insert failed before checkout).
 * The metadata was set by our server when it started the transaction with the secret
 * key, and this charge came from Paystack's own API or a signed webhook, so it can be
 * trusted. Only plain top-ups are recovered; purchases are left for a person to check.
 */
async function recoverTopUp(charge: Charge): Promise<PaymentRow | null> {
  const meta = (typeof charge.metadata === "string" ? safeJson(charge.metadata) : charge.metadata) ?? {};
  const userId = typeof meta.user_id === "string" ? meta.user_id : null;
  const credit = Number(meta.credit_kobo);
  const fee = Number(meta.fee_kobo ?? 0);
  if (meta.purpose !== "topup" || !userId || !/^[0-9a-f-]{36}$/i.test(userId)) return null;
  if (!Number.isSafeInteger(credit) || credit <= 0 || !Number.isSafeInteger(fee) || fee < 0) return null;
  const { error } = await admin()
    .from("payments")
    .upsert(
      { reference: charge.reference, user_id: userId, amount_kobo: credit, purpose: "topup", payload: { charge_kobo: credit + fee, fee_kobo: fee, recovered: true } },
      { onConflict: "reference", ignoreDuplicates: true },
    );
  if (error) return null;
  const { data } = await admin().from("payments").select("*").eq("reference", charge.reference).maybeSingle();
  return data as PaymentRow | null;
}

function safeJson(s: string): Record<string, unknown> | null {
  try {
    return JSON.parse(s) as Record<string, unknown>;
  } catch {
    return null;
  }
}
