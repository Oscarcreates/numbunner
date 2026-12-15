import "server-only";
import crypto from "node:crypto";
import { env } from "@/lib/env";
import { admin } from "@/lib/supabase/admin";
import { emails } from "@/lib/email";
import { call, ProviderError } from "./http";
import { OutOfStockError, type OtpProvider } from "./otp-types";

// https://www.textverified.com — API v2 (US non-VoIP numbers).
const ORIGIN = "https://www.textverified.com";
const BASE = `${ORIGIN}/api/pub/v2`;
const P = "textverified";

let token: { value: string; expiresAt: number } | null = null;

async function bearer() {
  if (token && Date.now() < token.expiresAt - 60_000) return token.value;
  const e = env();
  const { data } = await call<{ token: string; expiresAt: string }>(P, "auth", `${BASE}/auth`, {
    method: "POST",
    headers: { "X-API-KEY": e.TEXTVERIFIED_API_KEY, "X-API-USERNAME": e.TEXTVERIFIED_API_USERNAME },
  });
  token = { value: data.token, expiresAt: new Date(data.expiresAt).getTime() };
  return token.value;
}

async function tv<T>(action: string, path: string, init: RequestInit & { ref?: string; quiet?: boolean } = {}) {
  const t = await bearer();
  return call<T>(P, action, path.startsWith("http") ? path : path.startsWith("/api/") ? `${ORIGIN}${path}` : `${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

type Verification = {
  id: string;
  number: string;
  state: string;
  totalCost: number;
  cancel: { canCancel: boolean };
};

function toE164(n: string) {
  const d = n.replace(/\D/g, "");
  return d.length === 10 ? `+1${d}` : `+${d}`;
}

export const textverified: OtpProvider = {
  async buy({ providerService, maxPriceUsd, idempotencyKey }) {
    try {
      const { data, headers } = await tv<{ href?: string }>("create-verification", "/verifications", {
        method: "POST",
        ref: idempotencyKey,
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          serviceName: providerService,
          capability: "sms",
          maxPrice: maxPriceUsd,
        }),
      });
      // The docs say to follow the Location header (the body carries the same link).
      const href = headers.get("location") ?? data?.href ?? "";
      if (!href) throw new ProviderError(P, 500, "No verification link returned", data);
      const { data: v } = await tv<Verification>("get-verification", href, { ref: idempotencyKey });
      return { orderId: v.id, phoneE164: toE164(v.number), costUsd: v.totalCost };
    } catch (e) {
      const code = errorCode(e);
      // Documented create errors: Unavailable (no numbers), PricingFailure (price above maxPrice),
      // InsufficientBalance (our TextVerified balance), TooManyUnfinishedVerifications.
      if (code === "Unavailable" || code === "PricingFailure") {
        throw new OutOfStockError("No US numbers for this app right now");
      }
      if (code === "InsufficientBalance") await lowBalanceAlert();
      throw e;
    }
  },

  async check(orderId) {
    const { data: v } = await tv<Verification>("get-verification", `/verifications/${orderId}`, { ref: orderId });
    const { data: sms } = await tv<{ data: { createdAt: string; smsContent: string | null; parsedCode: string | null }[] }>(
      "get-sms",
      `/sms?reservationId=${encodeURIComponent(orderId)}`,
      { ref: orderId },
    );
    const latest = [...(sms?.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (latest?.smsContent || latest?.parsedCode) {
      return { state: "received", code: latest.parsedCode, text: latest.smsContent ?? "" };
    }
    if (v.state === "verificationPending") return { state: "waiting" };
    return { state: "closed" };
  },

  async cancel(orderId) {
    const { data: v } = await tv<Verification>("get-verification", `/verifications/${orderId}`, { ref: orderId });
    if (!v.cancel?.canCancel) return v.state !== "verificationPending";
    try {
      await tv("cancel", `/verifications/${orderId}/cancel`, { method: "POST", ref: orderId });
      return true;
    } catch {
      return false;
    }
  },

  async balanceUsd() {
    const { data } = await tv<{ currentBalance: number }>("balance", "/account/me");
    return data.currentBalance;
  },
};

function errorCode(e: unknown) {
  if (!(e instanceof ProviderError)) return null;
  const b = e.body as { errorCode?: unknown } | null | undefined;
  return typeof b?.errorCode === "string" ? b.errorCode : null;
}

/** Email the admin when a purchase fails for lack of TextVerified credit (at most every 6 hours). */
async function lowBalanceAlert() {
  try {
    const db = admin();
    const { data } = await db.from("settings").select("value").eq("key", "low_balance_alerted").maybeSingle<{ value: string }>();
    const last: Record<string, string> = data ? JSON.parse(data.value) : {};
    if (Date.now() - new Date(last.textverified ?? 0).getTime() < 6 * 3600_000) return;
    await emails.adminAlert("TextVerified balance is empty", [
      "A US Quick OTP purchase failed because the TextVerified account is out of credit.",
      "The customer was refunded. Top up at textverified.com to start selling US numbers again.",
    ]);
    last.textverified = new Date().toISOString();
    await db.from("settings").upsert({ key: "low_balance_alerted", value: JSON.stringify(last) });
  } catch (e) {
    console.error("[textverified] low balance alert failed", e);
  }
}

export type TextVerifiedService = { serviceName: string; description: string | null; refundability?: "default" | "neverRefundable" };

/** Apps TextVerified sells one-time US mobile (non-VoIP) verifications for. */
export async function textverifiedServices() {
  const { data } = await tv<TextVerifiedService[]>("services", "/services?numberType=mobile&reservationType=verification", { quiet: true });
  return data ?? [];
}

/** Today’s price in USD for one verification. Spends no credit. */
export async function textverifiedPrice(serviceName: string) {
  const { data } = await tv<{ price: number }>("price", "/pricing/verifications", {
    method: "POST",
    ref: serviceName,
    quiet: true,
    body: JSON.stringify({ serviceName, areaCode: false, carrier: false, numberType: "mobile", capability: "sms" }),
  });
  return data.price;
}

/** Estimated numbers in stock (TextVerified caps the figure at 9000). */
export async function textverifiedStock(serviceName: string) {
  const { data } = await tv<{ availableQuantity: number }>("inventory", "/inventory/verifications", {
    method: "POST",
    ref: serviceName,
    quiet: true,
    body: JSON.stringify({ serviceName, numberType: "mobile", capability: "sms" }),
  });
  return data.availableQuantity;
}

/** X-Webhook-Signature: HMAC-SHA512=<base64> over the raw body. */
export function verifyTextVerifiedSignature(raw: string, header: string | null, secret: string) {
  if (!header?.startsWith("HMAC-SHA512=")) return false;
  const got = Buffer.from(header.slice("HMAC-SHA512=".length));
  const expected = Buffer.from(crypto.createHmac("sha512", secret).update(raw).digest("base64"));
  return got.length === expected.length && crypto.timingSafeEqual(got, expected);
}
