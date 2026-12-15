import "server-only";
import { admin } from "@/lib/supabase/admin";
import { textverifiedPrice, textverifiedServices, textverifiedStock, type TextVerifiedService } from "@/lib/providers/textverified";
import { appSlug, upsertCatalogue, type SyncRow } from "@/lib/catalogue-sync";

export type TextVerifiedSync = {
  updated: number;
  /** New US apps added this run. */
  inserted: number;
  /** Rows whose provider app code TextVerified doesn’t list. They’re taken off sale. */
  unknown: string[];
  /** Apps TextVerified never refunds when no code arrives: a refund to the customer is your loss. */
  noRefund: string[];
  failed: string[];
  /** US apps TextVerified lists that we haven’t priced yet (they’re added over the next runs). */
  pending: number;
};

type Existing = { id: number; service: string; provider_service: string; active: boolean; stock: number; synced_at: string | null };

/** Run `fn` over `items`, at most `limit` at a time. */
async function pool<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/**
 * US (TextVerified) catalogue. Each run prices up to `batch` apps with TextVerified’s
 * price and inventory checks (neither spends credit): new apps first, then the ones
 * refreshed longest ago. Run every few minutes, the whole list stays current.
 */
export async function syncTextVerified(batch = 40): Promise<TextVerifiedSync> {
  const db = admin();
  const list = await textverifiedServices();
  // An empty list means something went wrong upstream: never take every US app off sale over it.
  if (!list.length) throw new Error("TextVerified returned no services");
  const byName = new Map(list.map((x) => [x.serviceName.toLowerCase(), x]));

  const { data } = await db
    .from("price_list")
    .select("id, service, provider_service, active, stock, synced_at")
    .eq("provider", "textverified")
    .range(0, 4999);
  const existing = (data ?? []) as Existing[];
  const out: TextVerifiedSync = { updated: 0, inserted: 0, unknown: [], noRefund: [], failed: [], pending: 0 };

  // Rows TextVerified no longer lists (test_* mock apps are never listed, so they’re kept).
  const gone = existing.filter((r) => !r.provider_service.startsWith("test_") && !byName.has(r.provider_service.toLowerCase()));
  out.unknown = gone.map((r) => r.provider_service);
  const goneIds = gone.filter((r) => r.active || r.stock).map((r) => r.id);
  if (goneIds.length) await db.from("price_list").update({ active: false, stock: 0, updated_at: new Date().toISOString() }).in("id", goneIds);

  // What to price this run: new apps, then existing rows oldest-synced first.
  const known = new Set(existing.map((r) => r.provider_service.toLowerCase()));
  const usedSlugs = new Set(existing.map((r) => r.service));
  const fresh: { slug: string; svc: TextVerifiedService }[] = [];
  for (const svc of list) {
    if (known.has(svc.serviceName.toLowerCase())) continue;
    const slug = appSlug(svc.serviceName);
    if (!slug || usedSlugs.has(slug)) continue;
    usedSlugs.add(slug);
    fresh.push({ slug, svc });
  }
  const stale = existing
    .filter((r) => !gone.includes(r))
    .sort((a, b) => (a.synced_at ?? "").localeCompare(b.synced_at ?? ""))
    .map((r) => ({ slug: r.service, svc: byName.get(r.provider_service.toLowerCase()) ?? { serviceName: r.provider_service, description: null } }));
  const newCount = Math.min(fresh.length, Math.ceil(batch / 2));
  const todo = [...fresh.slice(0, newCount), ...stale].slice(0, batch);
  out.pending = Math.max(0, fresh.length - newCount);

  const rows = await pool(todo, 6, async ({ slug, svc }): Promise<SyncRow | null> => {
    if (svc.refundability === "neverRefundable") out.noRefund.push(svc.serviceName);
    try {
      const [price, stock] = await Promise.all([textverifiedPrice(svc.serviceName), textverifiedStock(svc.serviceName).catch(() => null)]);
      return { service: slug, provider_service: svc.serviceName, country: "US", provider_country: "US", cost: price, stock: stock ?? 0, label: svc.description };
    } catch {
      out.failed.push(svc.serviceName);
      return null;
    }
  });
  const ok = rows.filter((r): r is SyncRow => r !== null);
  if (ok.length) {
    const r = await upsertCatalogue("textverified", ok);
    out.updated = r.updated;
    out.inserted = r.inserted;
  }
  return out;
}
