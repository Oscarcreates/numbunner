import "server-only";
import { admin } from "@/lib/supabase/admin";
import { textverifiedPrice, textverifiedServices, textverifiedStock } from "@/lib/providers/textverified";
import type { PriceRow } from "@/lib/types";

export type TextVerifiedSync = {
  updated: number;
  /** Rows whose provider app code TextVerified doesn’t list. They’re taken off sale. */
  unknown: string[];
  /** Apps TextVerified never refunds when no code arrives: a refund to the customer is your loss. */
  noRefund: string[];
  failed: string[];
};

/**
 * Refresh cost and stock for every TextVerified (US) price row from TextVerified’s
 * price and inventory checks. Neither spends credit. Call repriceAll() afterwards.
 */
export async function syncTextVerified(): Promise<TextVerifiedSync> {
  const db = admin();
  const { data } = await db.from("price_list").select("*").eq("provider", "textverified");
  const rows = (data ?? []) as PriceRow[];
  const out: TextVerifiedSync = { updated: 0, unknown: [], noRefund: [], failed: [] };
  if (!rows.length) return out;

  const list = await textverifiedServices();
  // An empty list means something went wrong upstream: never take every US app off sale over it.
  if (!list.length) throw new Error("TextVerified returned no services");
  const services = new Map(list.map((x) => [x.serviceName.toLowerCase(), x]));
  for (const r of rows) {
    const mock = r.provider_service.startsWith("test_"); // TextVerified test apps aren’t listed
    const svc = mock ? { serviceName: r.provider_service, description: null } : services.get(r.provider_service.toLowerCase());
    if (!svc) {
      out.unknown.push(r.provider_service);
      if (r.active || r.stock) {
        await db.from("price_list").update({ active: false, stock: 0, updated_at: new Date().toISOString() }).eq("id", r.id);
      }
      continue;
    }
    if ("refundability" in svc && svc.refundability === "neverRefundable") out.noRefund.push(r.provider_service);
    try {
      const [price, stock] = await Promise.all([
        textverifiedPrice(svc.serviceName),
        textverifiedStock(svc.serviceName).catch(() => null),
      ]);
      await db
        .from("price_list")
        .update({
          cost_usd: price,
          ...(stock === null ? {} : { stock }),
          provider_service: svc.serviceName,
          updated_at: new Date().toISOString(),
        })
        .eq("id", r.id);
      out.updated++;
    } catch {
      out.failed.push(r.provider_service);
    }
  }
  return out;
}
