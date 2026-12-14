import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { formatNaira } from "@/lib/money";
import { serviceName, countryName } from "@/lib/catalog";
import { SALE_KIND_LABEL } from "@/lib/sales";
import { AdminSetupError, bucketLabel, getOverview, getSeries, parseRange, resolveRange } from "@/lib/admin-data";
import { ColumnChart } from "@/components/admin/ColumnChart";
import { Kpi, PageHead, RangeFilter, SetupNeeded, adminStyles as s } from "@/components/admin/bits";
import { Empty, Notice, ui } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata: Metadata = { title: "Overview" };

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");

export default function Overview(props: PageProps<"/admin">) {
  return (
    <Suspense fallback={<PageSkeleton side={false} />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const range = await resolveRange(parseRange(sp.range));

  let o, series;
  try {
    [o, series] = await Promise.all([getOverview(range), getSeries(range)]);
  } catch (e) {
    if (e instanceof AdminSetupError) return <><PageHead title="Overview" /><SetupNeeded /></>;
    throw e;
  }
  const { data: balRow } = await admin().from("settings").select("value").eq("key", "provider_balances").maybeSingle<{ value: string }>();
  const balances = balRow ? (JSON.parse(balRow.value) as Record<string, number | null>) : null;
  const lowProvider = balances && Object.entries(balances).some(([k, v]) => k !== "at" && typeof v === "number" && v < 20);

  const profit = o.revenue - o.cost;
  const points = series.map((p) => {
    const costPart = Math.min(p.cost, p.revenue);
    return {
      label: bucketLabel(p.bucket, range.bucket),
      values: [costPart, Math.max(0, p.revenue - p.cost)],
      extra: [{ label: "Revenue", value: p.revenue }],
    };
  });
  const signupPoints = series.map((p) => ({ label: bucketLabel(p.bucket, range.bucket), values: [p.signups] }));
  const hasSales = series.some((p) => p.revenue > 0);
  const hasSignups = series.some((p) => p.signups > 0);

  return (
    <>
      <PageHead title="Overview" lead={`${range.label}. Revenue counts only what was sold and not refunded.`} />
      <RangeFilter path="/admin" current={range.key} />

      {o.open_reports || o.numbers_grace || lowProvider || o.unknown_cost_sales ? (
        <div className="stack-3">
          {o.open_reports ? (
            <Notice tone="warning">
              {o.open_reports} reported code{o.open_reports === 1 ? "" : "s"} waiting for you.{" "}
              <Link className="link-inline" href="/admin/orders?status=reported">Review reports</Link>
            </Notice>
          ) : null}
          {lowProvider ? (
            <Notice tone="warning">
              A provider balance is low, so purchases may start failing. <Link className="link-inline" href="/admin/system">See balances</Link>
            </Notice>
          ) : null}
          {o.numbers_grace ? (
            <Notice tone="info">
              {o.numbers_grace} number{o.numbers_grace === 1 ? " is" : "s are"} past renewal and will be released if not paid.{" "}
              <Link className="link-inline" href="/admin/numbers?status=grace">See numbers</Link>
            </Notice>
          ) : null}
          {o.unknown_cost_sales ? (
            <Notice tone="info">
              {o.unknown_cost_sales} sale{o.unknown_cost_sales === 1 ? " has" : "s have"} no cost recorded ({formatNaira(o.unknown_cost_revenue)}), so profit
              is overstated by up to that much. Add costs in <Link className="link-inline" href="/admin/pricing">Pricing and profit</Link>.
            </Notice>
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby="money" className="stack-4">
        <h2 id="money" className="sr-only">Money</h2>
        <div className="card stack-2">
          <span className="t-small c-secondary">Profit</span>
          <span className={s.hero}>{formatNaira(profit, { sign: profit < 0 })}</span>
          <span className="t-small c-secondary">
            {formatNaira(o.revenue)} revenue minus {formatNaira(o.cost)} provider costs. That’s {pct(profit, o.revenue)} of revenue.
          </span>
        </div>
        <div className={s.kpis}>
          <Kpi label="Revenue" value={formatNaira(o.revenue)} note={`${o.sales.toLocaleString("en-NG")} sales to ${o.buyers.toLocaleString("en-NG")} people`} />
          <Kpi label="Provider costs" value={formatNaira(o.cost)} />
          <Kpi label="Money topped up" value={formatNaira(o.topups)} note={`${o.topups_count.toLocaleString("en-NG")} top-ups`} />
          <Kpi label="Held in wallets now" value={formatNaira(o.wallet_total)} note="Owed to customers until they spend it" />
          <Kpi label="Refunds" value={formatNaira(o.refunds)} note="Back to wallets" />
        </div>
      </section>

      <section aria-labelledby="chart-title" className="card stack-4">
        <h2 id="chart-title" className="t-h3">Revenue and profit</h2>
        {hasSales ? (
          <ColumnChart
            title={`Revenue split into provider cost and profit, ${range.label.toLowerCase()}`}
            format="naira"
            series={[
              { key: "cost", label: "Provider cost", color: "var(--chart-2)" },
              { key: "profit", label: "Profit", color: "var(--chart-1)" },
            ]}
            points={points}
          />
        ) : (
          <Empty title="No sales in this period">Sales show here as soon as someone gets a code, buys or renews a number, or makes a paid call.</Empty>
        )}
      </section>

      <div className={s.twoCol}>
        <section aria-labelledby="by-kind" className="stack-4">
          <h2 id="by-kind" className="t-h3">What sold</h2>
          {o.by_kind.length ? (
            <div className={`card card--flush ${ui.tableWrap}`}>
              <table className={ui.table}>
                <thead>
                  <tr><th scope="col">Product</th><th scope="col" className={s.num}>Sales</th><th scope="col" className={s.num}>Revenue</th><th scope="col" className={s.num}>Profit</th></tr>
                </thead>
                <tbody>
                  {o.by_kind.map((k) => (
                    <tr key={k.kind}>
                      <th scope="row" style={{ fontWeight: 400 }}>
                        <Link className="link-inline" href={`/admin/sales?kind=${k.kind}&range=${range.key}`}>{SALE_KIND_LABEL[k.kind]}</Link>
                      </th>
                      <td className={s.num}>{k.sales.toLocaleString("en-NG")}</td>
                      <td className={s.num}>{formatNaira(k.revenue)}</td>
                      <td className={s.num}>{formatNaira(k.revenue - k.cost, { sign: k.revenue - k.cost < 0 })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="Nothing sold yet in this period" />
          )}
        </section>

        <section aria-labelledby="top-otp" className="stack-4">
          <h2 id="top-otp" className="t-h3">Top Quick OTP apps</h2>
          {o.top_otp.length ? (
            <div className={`card card--flush ${ui.tableWrap}`}>
              <table className={ui.table}>
                <thead>
                  <tr><th scope="col">App and country</th><th scope="col" className={s.num}>Codes</th><th scope="col" className={s.num}>Revenue</th></tr>
                </thead>
                <tbody>
                  {o.top_otp.map((t) => (
                    <tr key={`${t.service}-${t.country}`}>
                      <th scope="row" style={{ fontWeight: 400 }}>{serviceName(t.service)}, {countryName(t.country)}</th>
                      <td className={s.num}>{t.sales.toLocaleString("en-NG")}</td>
                      <td className={s.num}>{formatNaira(t.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No codes delivered in this period" />
          )}
        </section>
      </div>

      <section aria-labelledby="people" className="stack-4">
        <h2 id="people" className="t-h3">People and numbers</h2>
        <div className={s.kpis}>
          <Kpi label="New signups" value={o.signups.toLocaleString("en-NG")} note={`${o.users_total.toLocaleString("en-NG")} users in total`} />
          <Kpi label="Numbers bought" value={o.numbers_new.toLocaleString("en-NG")} note={`${o.numbers_active.toLocaleString("en-NG")} active now`} />
          <Kpi
            label="Quick OTP orders"
            value={o.otp_orders.toLocaleString("en-NG")}
            note={`${pct(o.otp_received, o.otp_orders)} got a code, ${o.otp_waiting} waiting now`}
          />
        </div>
        <div className="card stack-4">
          <h3 className="t-h3">Signups</h3>
          {hasSignups ? (
            <ColumnChart title={`New signups, ${range.label.toLowerCase()}`} format="count" series={[{ key: "signups", label: "Signups", color: "var(--chart-1)" }]} points={signupPoints} />
          ) : (
            <Empty title="No signups in this period" />
          )}
        </div>
      </section>
    </>
  );
}
