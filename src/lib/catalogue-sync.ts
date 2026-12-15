import "server-only";
import { admin } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";

/** Our app code for a provider's service name: lowercase, safe characters, a few renames. */
export function appSlug(providerName: string): string {
  const s = providerName.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
  if (s === "twitter") return "x";
  if (s === "servicenotlisted" || s === "any") return "other";
  return s;
}

export type SyncRow = {
  service: string;
  provider_service: string;
  country: string;
  provider_country: string;
  cost: number;
  stock: number;
  label?: string | null;
};

/** Send rows to the database in chunks; it updates existing rows and adds new in-stock ones. */
export async function upsertCatalogue(provider: "5sim" | "textverified", rows: SyncRow[]) {
  const db = admin();
  const s = await getSettings();
  let updated = 0;
  let inserted = 0;
  for (let i = 0; i < rows.length; i += 4000) {
    const { data, error } = await db.rpc("catalogue_upsert", {
      p_provider: provider,
      p_rows: rows.slice(i, i + 4000),
      p_fx: s.fx_ngn_per_usd,
      p_markup: s.markup_percent,
    });
    if (error) throw new Error(`catalogue_upsert failed: ${error.message}`);
    const r = data as { updated: number; inserted: number };
    updated += r.updated;
    inserted += r.inserted;
  }
  return { updated, inserted };
}

// 5sim lists rental durations alongside apps; they aren't apps.
const NOT_APPS = /^\d+(hour|hours|day|days|week|weeks|month|months)$/;

type FivesimPrices = Record<string, Record<string, Record<string, { cost: number; count: number }>>>;
type FivesimCountries = Record<string, { iso?: Record<string, number>; text_en?: string }>;

async function guest<T>(path: string): Promise<T> {
  const res = await fetch(`https://5sim.net/v1/guest${path}`, { cache: "no-store", signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`5sim ${path} failed with ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Every 5sim country × app in stock: cheapest in-stock operator's cost and total stock.
 * One download (about 10 MB), then a few bulk database calls. The US is sold through
 * TextVerified, so 5sim's “usa” is skipped.
 */
export async function syncFiveSim() {
  // A minute's margin so small clock differences between us and the database can't
  // mark rows from this very sync as missing.
  const started = new Date(Date.now() - 60_000).toISOString();
  const [prices, countries] = await Promise.all([guest<FivesimPrices>("/prices"), guest<FivesimCountries>("/countries")]);

  const rows: SyncRow[] = [];
  for (const [country, products] of Object.entries(prices)) {
    if (country === "usa") continue;
    const isoKeys = Object.keys(countries[country]?.iso ?? {});
    if (isoKeys.length !== 1) continue;
    const iso = isoKeys[0].toUpperCase();
    if (!/^[A-Z]{2}$/.test(iso)) continue;
    const seen = new Set<string>();
    for (const [product, operators] of Object.entries(products)) {
      if (NOT_APPS.test(product)) continue;
      const slug = appSlug(product);
      if (!slug || seen.has(slug)) continue;
      const live = Object.values(operators).filter((o) => o.count > 0 && o.cost > 0);
      if (!live.length) continue;
      seen.add(slug);
      rows.push({
        service: slug,
        provider_service: product,
        country: iso,
        provider_country: country,
        // Cheapest operator with stock. Purchases go to operator "any" with a 25% price ceiling.
        cost: Math.min(...live.map((o) => o.cost)),
        stock: live.reduce((n, o) => n + o.count, 0),
      });
    }
  }
  if (rows.length < 100) throw new Error(`5sim returned only ${rows.length} in-stock rows; not syncing`);

  const result = await upsertCatalogue("5sim", rows);
  const { data: missing } = await admin().rpc("catalogue_mark_missing", { p_provider: "5sim", p_before: started });
  return { rows: rows.length, ...result, outOfStock: (missing as number) ?? 0 };
}
