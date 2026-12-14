import "server-only";
import crypto from "node:crypto";
import { env } from "@/lib/env";
import { call } from "./http";

// https://paystack.com/docs — amounts are kobo.
const BASE = "https://api.paystack.co";
const P = "paystack";

type Envelope<T> = { status: boolean; message: string; data: T };

async function ps<T>(action: string, path: string, init: RequestInit & { ref?: string } = {}) {
  const { data } = await call<Envelope<T>>(P, action, `${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${env().PAYSTACK_SECRET_KEY}`, "Content-Type": "application/json" },
  });
  if (!data.status) throw new Error(`Paystack ${action}: ${data.message}`);
  return data.data;
}

export type Channel = "card" | "bank_transfer" | "ussd" | "bank";

export async function initializeTransaction(input: {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl: string;
  channels: Channel[];
  metadata: Record<string, unknown>;
}) {
  return ps<{ authorization_url: string; access_code: string; reference: string }>("initialize", "/transaction/initialize", {
    method: "POST",
    ref: input.reference,
    body: JSON.stringify({
      email: input.email,
      amount: input.amountKobo,
      currency: "NGN",
      reference: input.reference,
      callback_url: input.callbackUrl,
      channels: input.channels,
      metadata: input.metadata,
    }),
  });
}

export type Charge = {
  id: number;
  status: string;
  reference: string;
  amount: number;
  currency: string;
  channel: string;
  fees: number | null;
  metadata: Record<string, unknown> | string | null;
  customer: { email: string; customer_code: string };
  authorization?: { last4?: string; brand?: string; channel?: string; receiver_bank_account_number?: string; sender_bank?: string; bank?: string | null };
};

export async function verifyTransaction(reference: string) {
  return ps<Charge>("verify", `/transaction/verify/${encodeURIComponent(reference)}`, { ref: reference });
}

export async function createCustomer(input: { email: string; firstName: string; lastName: string; phone: string }) {
  return ps<{ customer_code: string }>("create-customer", "/customer", {
    method: "POST",
    ref: input.email,
    body: JSON.stringify({ email: input.email, first_name: input.firstName, last_name: input.lastName, phone: input.phone }),
  });
}

export async function createDedicatedAccount(customerCode: string) {
  return ps<{ account_number: string; account_name: string; bank: { name: string } }>("dedicated-account", "/dedicated_account", {
    method: "POST",
    ref: customerCode,
    body: JSON.stringify({ customer: customerCode, preferred_bank: "wema-bank" }),
  });
}

/** x-paystack-signature: hex HMAC-SHA512 of the raw body with the secret key. */
export function verifyPaystackSignature(raw: string, signature: string | null) {
  if (!signature) return false;
  const expected = crypto.createHmac("sha512", env().PAYSTACK_SECRET_KEY).update(raw).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Paystack's Nigerian fee schedule, so we can show it honestly before checkout.
 * Local: 1.5% + ₦100 (₦100 waived under ₦2,500), capped at ₦2,000. Transfers to a
 * dedicated account: 1%, capped at ₦300. Numbunner passes the fee on at cost.
 */
export function paystackFeeKobo(amountKobo: number, channel: "local" | "dedicated" = "local") {
  if (channel === "dedicated") return Math.min(Math.ceil(amountKobo / 100), 30000);
  const flat = amountKobo < 250000 ? 0 : 10000;
  return Math.min(Math.ceil((amountKobo * 15) / 1000) + flat, 200000);
}
