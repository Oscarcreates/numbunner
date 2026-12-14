import "server-only";
import { env } from "@/lib/env";
import { call, ProviderError } from "./http";
import { OutOfStockError, type OtpProvider } from "./otp-types";

// https://5sim.net — all non-US Quick OTP numbers. No webhooks: we poll /v1/user/check.
const BASE = "https://5sim.net/v1";
const P = "5sim";

// Some 5sim failures are plain text with HTTP 200.
const TEXT_ERRORS = [
  "no free phones", "not enough user balance", "not enough rating", "select country", "select operator",
  "bad country", "bad operator", "no product", "server offline", "order not found", "order expired",
  "order has sms", "hosting order", "order no sms", "record not found",
];

type Order = {
  id: number;
  phone: string;
  price: number;
  status: "PENDING" | "RECEIVED" | "CANCELED" | "TIMEOUT" | "FINISHED" | "BANNED";
  sms: { code?: string; text?: string }[] | null;
};

async function fs<T>(action: string, path: string, ref?: string) {
  const { data } = await call<T | string>(P, action, `${BASE}${path}`, {
    ref,
    headers: { Authorization: `Bearer ${env().FIVESIM_API_KEY}`, Accept: "application/json" },
  });
  if (typeof data === "string") {
    const msg = data.trim().toLowerCase();
    if (msg === "no free phones" || msg === "no product") throw new OutOfStockError("No numbers in stock right now");
    if (TEXT_ERRORS.includes(msg)) throw new ProviderError(P, 200, msg, data);
    throw new ProviderError(P, 200, "Unexpected response", data);
  }
  return data as T;
}

export const fivesim: OtpProvider = {
  async buy({ providerService, providerCountry, maxPriceUsd, idempotencyKey }) {
    // 5sim prices are in its own credits; maxPrice only applies with operator "any".
    const path =
      `/user/buy/activation/${encodeURIComponent(providerCountry)}/any/${encodeURIComponent(providerService)}` +
      `?maxPrice=${encodeURIComponent(String(maxPriceUsd))}`;
    const o = await fs<Order>("buy", path, idempotencyKey);
    return { orderId: String(o.id), phoneE164: o.phone.startsWith("+") ? o.phone : `+${o.phone}`, costUsd: o.price };
  },

  async check(orderId) {
    const o = await fs<Order>("check", `/user/check/${encodeURIComponent(orderId)}`, orderId);
    const sms = (o.sms ?? []).filter((s) => s.text || s.code);
    if (sms.length) {
      const last = sms[sms.length - 1];
      return { state: "received", code: last.code ?? null, text: last.text ?? "" };
    }
    if (o.status === "PENDING") return { state: "waiting" };
    return { state: "closed" };
  },

  async cancel(orderId) {
    try {
      await fs<Order>("cancel", `/user/cancel/${encodeURIComponent(orderId)}`, orderId);
      return true;
    } catch (e) {
      // Already closed at the provider counts as cancelled; "order has sms" does not.
      if (e instanceof ProviderError && (e.message === "order expired" || e.message === "order not found")) return true;
      return false;
    }
  },

  async balanceUsd() {
    const p = await fs<{ balance: number }>("balance", "/user/profile");
    return Number(p.balance ?? 0);
  },
};

/** Guest price lookup for the sync job: returns the cheapest cost and total stock. */
export async function fivesimPrice(providerCountry: string, providerService: string) {
  const res = await fetch(
    `${BASE}/guest/prices?country=${encodeURIComponent(providerCountry)}&product=${encodeURIComponent(providerService)}`,
    { cache: "no-store", signal: AbortSignal.timeout(10000) },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as Record<string, Record<string, Record<string, { cost: number; count: number }>>>;
  // Parse defensively: country → product → operator, or product → country → operator.
  const ops = json?.[providerCountry]?.[providerService] ?? json?.[providerService]?.[providerCountry];
  if (!ops) return null;
  const list = Object.values(ops).filter((o) => o.count > 0);
  if (!list.length) return { cost: 0, count: 0 };
  return { cost: Math.min(...list.map((o) => o.cost)), count: list.reduce((n, o) => n + o.count, 0) };
}
