import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { formatNaira } from "@/lib/money";
import { formatDay, formatTime, formatPhone } from "@/lib/format";
import { serviceName, countryName } from "@/lib/catalog";
import { PER_PAGE, pageParam, qs, str } from "@/lib/admin-data";
import type { OtpOrder } from "@/lib/types";
import { ChipLinks, PageHead, Pager, adminStyles as s } from "@/components/admin/bits";
import { Badge, Empty, SubmitButton, ui } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";
import { dismissReportAction, refundOrderAction } from "../actions";

export const metadata: Metadata = { title: "Quick OTP orders" };

const STATUSES = [
  { value: "", label: "All" },
  { value: "reported", label: "Reported" },
  { value: "waiting", label: "Waiting" },
  { value: "received", label: "Got a code" },
  { value: "refunded", label: "Refunded" },
  { value: "cancelled", label: "Cancelled" },
];
const TONE = { received: "success", waiting: "info", refunded: "neutral", cancelled: "neutral", expired: "neutral" } as const;
const LABEL = { received: "Got a code", waiting: "Waiting", refunded: "Refunded", cancelled: "Cancelled", expired: "Expired" } as const;

type Order = OtpOrder & { report_note: string | null; cost_usd: number | null };

export default function OrdersPage(props: PageProps<"/admin/orders">) {
  return (
    <Suspense fallback={<PageSkeleton side={false} />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/admin/orders">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const status = STATUSES.some((x) => x.value === str(sp.status)) ? str(sp.status) : "";
  const page = pageParam(sp.page);

  let q = admin()
    .from("otp_orders")
    .select("*", { count: "exact" })
    .order(status === "reported" ? "reported_at" : "created_at", { ascending: false })
    .range((page - 1) * PER_PAGE, page * PER_PAGE - 1);
  if (status === "reported") q = q.not("reported_at", "is", null).neq("status", "refunded");
  else if (status) q = q.eq("status", status);
  const { data, count } = await q;
  const orders = (data ?? []) as Order[];

  const ids = [...new Set(orders.map((o) => o.user_id))];
  const { data: people } = ids.length ? await admin().from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const name = new Map((people ?? []).map((p) => [p.id as string, (p.full_name as string) || "No name"]));
  const back = `/admin/orders${qs({ status, page: page > 1 ? page : undefined })}`;

  return (
    <>
      <PageHead title="Quick OTP orders" lead="Each order, what happened to it, and the code that arrived. Reported codes can be refunded here." />
      <ChipLinks label="Status" path="/admin/orders" param="status" current={status} options={STATUSES} />
      {orders.length ? (
        <div className={`card card--flush ${ui.tableWrap}`}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Customer</th>
                <th scope="col">App and country</th>
                <th scope="col">Number</th>
                <th scope="col">Status</th>
                <th scope="col">Code</th>
                <th scope="col" className={s.num}>Price</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const reported = o.reported_at && o.status !== "refunded";
                return (
                  <tr key={o.id}>
                    <td className={s.nowrap}>{formatDay(o.created_at)}, {formatTime(o.created_at)}</td>
                    <td><Link className="link-inline" href={`/admin/users/${o.user_id}`}>{name.get(o.user_id) ?? "Open"}</Link></td>
                    <td>{serviceName(o.service)}, {countryName(o.country)}<br /><span className="t-small c-muted">{o.provider === "5sim" ? "5sim" : "TextVerified"}</span></td>
                    <td className={`t-mono ${s.nowrap}`}>{o.phone_e164 ? formatPhone(o.phone_e164) : "–"}</td>
                    <td>
                      <span className="stack-1">
                        <span className="row-2">
                          <Badge tone={TONE[o.status]}>{LABEL[o.status]}</Badge>
                          {reported ? <Badge tone="warning">Reported</Badge> : null}
                        </span>
                        {reported ? <span className="t-small c-secondary">{o.report_note || "No note"}</span> : null}
                      </span>
                    </td>
                    <td>
                      {o.code ? <span className="t-mono">{o.code}</span> : "–"}
                      {o.full_message ? <details><summary className="t-small">Full message</summary><p className="t-small c-secondary" style={{ maxWidth: "20rem" }}>{o.full_message}</p></details> : null}
                    </td>
                    <td className={s.num}>{formatNaira(Number(o.price_kobo))}</td>
                    <td>
                      {reported ? (
                        <div className={s.inline}>
                          <form action={refundOrderAction}>
                            <input type="hidden" name="back" value={back} />
                            <input type="hidden" name="id" value={o.id} />
                            <SubmitButton variant="secondary">Refund {formatNaira(Number(o.price_kobo))}</SubmitButton>
                          </form>
                          <form action={dismissReportAction}>
                            <input type="hidden" name="back" value={back} />
                            <input type="hidden" name="id" value={o.id} />
                            <SubmitButton variant="ghost">Close report</SubmitButton>
                          </form>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title={status === "reported" ? "No open reports" : "No orders match"}>
          {status === "reported" ? "When someone reports a wrong code, it shows here." : undefined}
        </Empty>
      )}
      <Pager path="/admin/orders" page={page} total={count ?? 0} perPage={PER_PAGE} keep={{ status }} />
    </>
  );
}
