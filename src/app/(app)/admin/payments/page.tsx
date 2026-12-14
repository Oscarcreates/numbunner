import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { formatNaira } from "@/lib/money";
import { formatDay, formatTime } from "@/lib/format";
import { PER_PAGE, pageParam, parseRange, resolveRange, str } from "@/lib/admin-data";
import type { WalletTx } from "@/lib/types";
import { ChipLinks, PageHead, Pager, RangeFilter, adminStyles as s } from "@/components/admin/bits";
import { Badge, Empty, ui } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata: Metadata = { title: "Top-ups" };

const STATUSES = [
  { value: "", label: "All" },
  { value: "done", label: "Received" },
  { value: "pending", label: "Pending" },
  { value: "failed", label: "Failed" },
];

export default function PaymentsPage(props: PageProps<"/admin/payments">) {
  return (
    <Suspense fallback={<PageSkeleton side={false} />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/admin/payments">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const range = await resolveRange(parseRange(sp.range));
  const status = STATUSES.some((x) => x.value === str(sp.status)) ? str(sp.status) : "";
  const page = pageParam(sp.page);

  let q = admin()
    .from("wallet_transactions")
    .select("*", { count: "exact" })
    .in("type", ["topup", "adjustment"])
    .gte("created_at", range.from.toISOString())
    .lt("created_at", range.to.toISOString())
    .order("created_at", { ascending: false })
    .range((page - 1) * PER_PAGE, page * PER_PAGE - 1);
  if (status) q = q.eq("status", status);
  const { data, count } = await q;
  const rows = (data ?? []) as WalletTx[];

  // Card checkouts started but never paid (no webhook, no return): useful when someone says "I paid".
  const { data: pending } = await admin()
    .from("payments")
    .select("reference, user_id, amount_kobo, purpose, created_at")
    .eq("status", "pending")
    .gte("created_at", range.from.toISOString())
    .order("created_at", { ascending: false })
    .limit(20);

  const ids = [...new Set([...rows.map((r) => r.user_id), ...(pending ?? []).map((p) => p.user_id as string)])];
  const { data: people } = ids.length ? await admin().from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const name = new Map((people ?? []).map((p) => [p.id as string, (p.full_name as string) || "No name"]));

  return (
    <>
      <PageHead title="Top-ups" lead="Money people added to their wallets, and corrections made by admins. This is cash in, not profit." />
      <div className="stack-3">
        <RangeFilter path="/admin/payments" current={range.key} keep={{ status }} />
        <ChipLinks label="Status" path="/admin/payments" param="status" current={status} options={STATUSES} keep={{ range: range.key }} />
      </div>
      {rows.length ? (
        <div className={`card card--flush ${ui.tableWrap}`}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Customer</th>
                <th scope="col">What</th>
                <th scope="col">How</th>
                <th scope="col">Status</th>
                <th scope="col" className={s.num}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className={s.nowrap}>{formatDay(r.created_at)}, {formatTime(r.created_at)}</td>
                  <td><Link className="link-inline" href={`/admin/users/${r.user_id}`}>{name.get(r.user_id) ?? "Open"}</Link></td>
                  <td>{r.description}<br /><span className="t-small c-muted t-mono">{r.reference.replace(/^(paystack|paystack-failed):/, "")}</span></td>
                  <td>{r.method ?? "–"}</td>
                  <td><Badge tone={r.status === "done" ? "success" : r.status === "failed" ? "danger" : "warning"}>{r.status === "done" ? "Received" : r.status === "failed" ? "Failed" : "Pending"}</Badge></td>
                  <td className={s.num}>{formatNaira(Number(r.amount_kobo), { sign: r.type === "adjustment" })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No top-ups in this period" />
      )}
      <Pager path="/admin/payments" page={page} total={count ?? 0} perPage={PER_PAGE} keep={{ range: range.key, status }} />

      <section aria-labelledby="unpaid" className="stack-4">
        <h2 id="unpaid" className="t-h3">Checkouts not confirmed</h2>
        <p className="c-secondary t-small">
          Card, USSD or transfer checkouts that Paystack hasn’t confirmed. If someone says they paid, find the reference in the Paystack
          dashboard. If Paystack shows it as successful, open <span className="t-mono">/pay/return?reference=…</span> while signed in as them,
          or correct their wallet by hand.
        </p>
        {pending?.length ? (
          <div className={`card card--flush ${ui.tableWrap}`}>
            <table className={ui.table}>
              <thead><tr><th scope="col">Started</th><th scope="col">Customer</th><th scope="col">For</th><th scope="col">Reference</th><th scope="col" className={s.num}>Amount</th></tr></thead>
              <tbody>
                {pending.map((p) => (
                  <tr key={p.reference as string}>
                    <td className={s.nowrap}>{formatDay(p.created_at as string)}, {formatTime(p.created_at as string)}</td>
                    <td><Link className="link-inline" href={`/admin/users/${p.user_id}`}>{name.get(p.user_id as string) ?? "Open"}</Link></td>
                    <td>{p.purpose === "topup" ? "Top-up" : p.purpose === "number" ? "Number" : "Quick OTP"}</td>
                    <td className="t-mono t-small">{p.reference as string}</td>
                    <td className={s.num}>{formatNaira(Number(p.amount_kobo))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="None" />
        )}
      </section>
    </>
  );
}
