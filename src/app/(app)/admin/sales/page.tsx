import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { formatNaira } from "@/lib/money";
import { formatDay, formatTime } from "@/lib/format";
import { SALE_KIND_LABEL, type SaleKind } from "@/lib/sales";
import { AdminSetupError, PER_PAGE, getOverview, pageParam, parseRange, qs, resolveRange, str } from "@/lib/admin-data";
import { ChipLinks, Kpi, PageHead, Pager, RangeFilter, SetupNeeded, adminStyles as s } from "@/components/admin/bits";
import { Badge, Empty, ui } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata: Metadata = { title: "Sales" };

type Sale = {
  id: string;
  reference: string;
  user_id: string | null;
  kind: SaleKind;
  description: string;
  revenue_kobo: number;
  cost_kobo: number | null;
  refunded_at: string | null;
  created_at: string;
};

const KINDS = [{ value: "", label: "Everything" }, ...Object.entries(SALE_KIND_LABEL).map(([value, label]) => ({ value, label }))];

export default function SalesPage(props: PageProps<"/admin/sales">) {
  return (
    <Suspense fallback={<PageSkeleton side={false} />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/admin/sales">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const range = await resolveRange(parseRange(sp.range));
  const kind = KINDS.some((k) => k.value === str(sp.kind)) ? str(sp.kind) : "";
  const page = pageParam(sp.page);
  const keep = { range: range.key, kind };

  let overview;
  try {
    overview = await getOverview(range);
  } catch (e) {
    if (e instanceof AdminSetupError) return <><PageHead title="Sales" /><SetupNeeded /></>;
    throw e;
  }
  const totals = kind ? overview.by_kind.filter((k) => k.kind === kind) : overview.by_kind;
  const revenue = totals.reduce((a, k) => a + k.revenue, 0);
  const cost = totals.reduce((a, k) => a + k.cost, 0);
  const count = totals.reduce((a, k) => a + k.sales, 0);

  let q = admin()
    .from("sales")
    .select("*", { count: "exact" })
    .gte("created_at", range.from.toISOString())
    .lt("created_at", range.to.toISOString())
    .order("created_at", { ascending: false })
    .range((page - 1) * PER_PAGE, page * PER_PAGE - 1);
  if (kind) q = q.eq("kind", kind);
  const { data, count: total } = await q;
  const sales = (data ?? []) as Sale[];

  const ids = [...new Set(sales.map((x) => x.user_id).filter(Boolean))] as string[];
  const { data: people } = ids.length ? await admin().from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const name = new Map((people ?? []).map((p) => [p.id as string, (p.full_name as string) || "No name"]));

  return (
    <>
      <PageHead title="Sales" lead="Every number, renewal, code and paid call sold, with what it cost you.">
        <a className="link" href={`/admin/sales/export${qs(keep)}`} download>
          Download as CSV
        </a>
      </PageHead>
      <div className="stack-3">
        <RangeFilter path="/admin/sales" current={range.key} keep={{ kind }} />
        <ChipLinks label="Product" path="/admin/sales" param="kind" current={kind} options={KINDS} keep={{ range: range.key }} />
      </div>
      <div className={s.kpis}>
        <Kpi label="Revenue" value={formatNaira(revenue)} note={`${count.toLocaleString("en-NG")} sales, refunds excluded`} />
        <Kpi label="Provider costs" value={formatNaira(cost)} />
        <Kpi label="Profit" value={formatNaira(revenue - cost, { sign: revenue - cost < 0 })} note={revenue ? `${Math.round(((revenue - cost) / revenue) * 100)}% of revenue` : undefined} />
      </div>
      {sales.length ? (
        <div className={`card card--flush ${ui.tableWrap}`}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">What</th>
                <th scope="col">Customer</th>
                <th scope="col" className={s.num}>Price</th>
                <th scope="col" className={s.num}>Cost</th>
                <th scope="col" className={s.num}>Profit</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((x) => {
                const profit = x.cost_kobo === null ? null : Number(x.revenue_kobo) - Number(x.cost_kobo);
                return (
                  <tr key={x.id}>
                    <td className={s.nowrap}>{formatDay(x.created_at)}, {formatTime(x.created_at)}</td>
                    <td>
                      <span className="stack-1">
                        <span>{x.description}</span>
                        <span className="row-2">
                          <span className="t-small c-muted">{SALE_KIND_LABEL[x.kind]}</span>
                          {x.refunded_at ? <Badge tone="warning">Refunded</Badge> : null}
                        </span>
                      </span>
                    </td>
                    <td>
                      {x.user_id ? (
                        <Link className="link-inline" href={`/admin/users/${x.user_id}`}>{name.get(x.user_id) ?? "Open"}</Link>
                      ) : (
                        <span className="c-muted">Deleted account</span>
                      )}
                    </td>
                    <td className={s.num}>{formatNaira(Number(x.revenue_kobo))}</td>
                    <td className={s.num}>{x.cost_kobo === null ? <span className="c-muted">Not set</span> : formatNaira(Number(x.cost_kobo))}</td>
                    <td className={s.num}>{profit === null ? <span className="c-muted">Unknown</span> : formatNaira(profit, { sign: profit < 0 })}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No sales in this period">Try a longer date range.</Empty>
      )}
      <Pager path="/admin/sales" page={page} total={total ?? 0} perPage={PER_PAGE} keep={keep} />
    </>
  );
}
