import "server-only";
import crypto from "node:crypto";
import { env } from "@/lib/env";
import { call, ProviderError } from "./http";
import { OutOfStockError, type OtpProvider } from "./otp-types";

// https://www.textverified.com — API v2 (US non-VoIP numbers).
const BASE = "https://www.textverified.com/api/pub/v2";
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

async function tv<T>(action: string, path: string, init: RequestInit & { ref?: string } = {}) {
  const t = await bearer();
  return call<T>(P, action, path.startsWith("http") ? path : `${BASE}${path}`, {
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
      const { data, headers } = await tv<{ href: string }>("create-verification", "/verifications", {
        method: "POST",
        ref: idempotencyKey,
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          serviceName: providerService,
          capability: "sms",
          maxPrice: maxPriceUsd,
        }),
      });
      const href = data?.href ?? headers.get("location") ?? "";
      const id = href.split("/").filter(Boolean).pop();
      if (!id) throw new ProviderError(P, 500, "No verification id returned", data);
      const { data: v } = await tv<Verification>("get-verification", `/verifications/${id}`, { ref: id });
      return { orderId: v.id, phoneE164: toE164(v.number), costUsd: v.totalCost };
    } catch (e) {
      if (e instanceof ProviderError && (e.status === 400 || e.status === 409)) {
        const desc = JSON.stringify(e.body ?? "").toLowerCase();
        if (desc.includes("price") || desc.includes("stock") || desc.includes("unavailable")) {
          throw new OutOfStockError("No US numbers for this app right now");
        }
      }
      throw e;
    }
  },

  async check(orderId) {
    const { data: v } = await tv<Verification>("get-verification", `/verifications/${orderId}`, { ref: orderId });
    const { data: sms } = await tv<{ data: { smsContent: string | null; parsedCode: string | null }[] }>(
      "get-sms",
      `/sms?reservationId=${encodeURIComponent(orderId)}`,
      { ref: orderId },
    );
    const latest = sms?.data?.[0];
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

/** X-Webhook-Signature: HMAC-SHA512=<base64> over the raw body. */
export function verifyTextVerifiedSignature(raw: string, header: string | null, secret: string) {
  if (!header?.startsWith("HMAC-SHA512=")) return false;
  const got = Buffer.from(header.slice("HMAC-SHA512=".length));
  const expected = Buffer.from(crypto.createHmac("sha512", secret).update(raw).digest("base64"));
  return got.length === expected.length && crypto.timingSafeEqual(got, expected);
}
