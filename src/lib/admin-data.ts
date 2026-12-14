import "server-only";
import { admin } from "@/lib/supabase/admin";
import type { SaleKind } from "@/lib/sales";

// ───────────── Date ranges ─────────────

export const RANGES = [
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "90d", label: "Last 90 days" },
  { key: "12m", label: "Last 12 months" },
  { key: "all", label: "All time" },
] as const;
export type RangeKey = (typeof RANGES)[number]["key"];
export type Bucket = "day" | "week" | "month";

export type Range = { key: RangeKey; label: string; from: Date; to: Date; bucket: Bucket };

const DAY = 86400_000;

export function parseRange(raw: unknown): RangeKey {
  return RANGES.some((r) => r.key === raw) ? (raw as RangeKey) : "30d";
}

/** Resolve a range to dates. "All time" starts at the first signup. */
export async function resolveRange(key: RangeKey): Promise<Range> {
  const to = new Date();
  const label = RANGES.find((r) => r.key === key)!.label;
  if (key === "7d") return { key, label, from: new Date(to.getTime() - 7 * DAY), to, bucket: "day" };
  if (key === "30d") return { key, label, from: new Date(to.getTime() - 30 * DAY), to, bucket: "day" };
  if (key === "90d") return { key, label, from: new Date(to.getTime() - 90 * DAY), to, bucket: "week" };
  if (key === "12m") return { key, label, from: new Date(to.getTime() - 365 * DAY), to, bucket: "month" };
  const { data } = await admin().from("profiles").select("created_at").order("created_at", { ascending: true }).limit(1).maybeSingle<{ created_at: string }>();
  const first = data ? new Date(data.created_at) : new Date(to.getTime() - 30 * DAY);
  const span = to.getTime() - first.getTime();
  return { key, label, from: first, to, bucket: span <= 45 * DAY ? "day" : span <= 200 * DAY ? "week" : "month" };
}

// ───────────── Reports ─────────────

export type KindRow = { kind: SaleKind; sales: number; revenue: number; cost: number; unknown: number };
export type TopOtp = { service: string; country: string; sales: number; revenue: number };

export type Overview = {
  revenue: number;
  cost: number;
  sales: number;
  buyers: number;
  unknown_cost_sales: number;
  unknown_cost_revenue: number;
  by_kind: KindRow[];
  refunds: number;
  topups: number;
  topups_count: number;
  signups: number;
  users_total: number;
  wallet_total: number;
  numbers_active: number;
  numbers_grace: number;
  numbers_new: number;
  otp_orders: number;
  otp_received: number;
  otp_waiting: number;
  open_reports: number;
  top_otp: TopOtp[];
};

export type SeriesPoint = { bucket: string; revenue: number; cost: number; sales: number; signups: number };

/** Thrown when the admin migration hasn't been run yet, so pages can say so plainly. */
export class AdminSetupError extends Error {}

function check<T>(res: { data: T | null; error: { message: string; code?: string } | null }, what: string): T {
  if (res.error) {
    if (res.error.code === "PGRST202" || /function .* does not exist|Could not find the function/i.test(res.error.message)) {
      throw new AdminSetupError(what);
    }
    throw new Error(`${what}: ${res.error.message}`);
  }
  return res.data as T;
}

const num = (v: unknown) => Number(v ?? 0);

export async function getOverview(r: Range): Promise<Overview> {
  const raw = check(await admin().rpc("admin_overview", { p_from: r.from.toISOString(), p_to: r.to.toISOString() }), "admin_overview") as Record<string, unknown>;
  const o = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v : num(v)])) as unknown as Overview;
  o.by_kind = (raw.by_kind as KindRow[]).map((k) => ({ ...k, sales: num(k.sales), revenue: num(k.revenue), cost: num(k.cost), unknown: num(k.unknown) }));
  o.top_otp = (raw.top_otp as TopOtp[]).map((t) => ({ ...t, sales: num(t.sales), revenue: num(t.revenue) }));
  return o;
}

export async function getSeries(r: Range): Promise<SeriesPoint[]> {
  const rows = check(
    await admin().rpc("admin_series", { p_from: r.from.toISOString(), p_to: r.to.toISOString(), p_bucket: r.bucket }),
    "admin_series",
  ) as SeriesPoint[];
  return rows.map((p) => ({ bucket: p.bucket, revenue: num(p.revenue), cost: num(p.cost), sales: num(p.sales), signups: num(p.signups) }));
}

export type AdminUser = {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  balance_kobo: number;
  active_numbers: number;
  spent_kobo: number;
  is_admin: boolean;
  total: number;
};

/** Escape LIKE wildcards so a search for "50%" matches literally. */
function likeSafe(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function getUsers(search: string, page: number, perPage = PER_PAGE) {
  const rows = check(
    await admin().rpc("admin_users", { p_search: likeSafe(search.trim().slice(0, 80)), p_limit: perPage, p_offset: (page - 1) * perPage }),
    "admin_users",
  ) as AdminUser[];
  const users = rows.map((u) => ({
    ...u,
    balance_kobo: num(u.balance_kobo),
    active_numbers: num(u.active_numbers),
    spent_kobo: num(u.spent_kobo),
    total: num(u.total),
  }));
  return { users, total: users[0]?.total ?? 0 };
}

// ───────────── Paging & params ─────────────

export const PER_PAGE = 50;

export function pageParam(raw: unknown) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n < 100000 ? n : 1;
}

export function str(raw: unknown) {
  return typeof raw === "string" ? raw : "";
}

/** Build a query string, dropping empty values. */
export function qs(params: Record<string, string | number | undefined | null>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function bucketLabel(bucket: string, kind: Bucket) {
  const d = new Date(`${bucket}T12:00:00Z`);
  if (kind === "month") return d.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return kind === "week" ? `Week of ${day}` : day;
}
