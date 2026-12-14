import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { formatDay, formatPhone } from "@/lib/format";
import { countryName } from "@/lib/catalog";
import { PER_PAGE, pageParam, str } from "@/lib/admin-data";
import type { NumberRow } from "@/lib/types";
import { ChipLinks, PageHead, Pager, adminStyles as s } from "@/components/admin/bits";
import { Badge, Button, Empty, ui } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata: Metadata = { title: "Numbers" };

const STATUSES = [
  { value: "", label: "Not released" },
  { value: "active", label: "Active" },
  { value: "grace", label: "Renewal failed" },
  { value: "released", label: "Released" },
  { value: "all", label: "All" },
];

export default function NumbersPage(props: PageProps<"/admin/numbers">) {
  return (
    <Suspense fallback={<PageSkeleton side={false} />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/admin/numbers">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const status = STATUSES.some((x) => x.value === str(sp.status)) ? str(sp.status) : "";
  const search = str(sp.q).replace(/[^\d+]/g, "").slice(0, 20);
  const page = pageParam(sp.page);

  let q = admin()
    .from("numbers")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PER_PAGE, page * PER_PAGE - 1);
  if (status === "") q = q.neq("status", "released");
  else if (status !== "all") q = q.eq("status", status);
  if (search) q = q.ilike("phone_e164", `%${search}%`);
  const { data, count } = await q;
  const nums = (data ?? []) as (NumberRow & { forward_to: string | null })[];

  const ids = [...new Set(nums.map((n) => n.user_id))];
  const { data: people } = ids.length ? await admin().from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const name = new Map((people ?? []).map((p) => [p.id as string, (p.full_name as string) || "No name"]));

  return (
    <>
      <PageHead title="Numbers" lead="Monthly numbers people have bought. Released numbers have gone back to Telnyx." />
      <div className="stack-3">
        <ChipLinks label="Status" path="/admin/numbers" param="status" current={status} options={STATUSES} keep={{ q: search }} />
        <form action="/admin/numbers" method="get" role="search" className={s.inline}>
          <input type="hidden" name="status" value={status} />
          <label htmlFor="q" className="sr-only">Search by number</label>
          <input id="q" name="q" type="search" inputMode="tel" className={s.inputSearch} defaultValue={search} placeholder="Number, e.g. +1415" />
          <Button type="submit" variant="secondary">Search</Button>
        </form>
      </div>
      {nums.length ? (
        <div className={`card card--flush ${ui.tableWrap}`}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Number</th>
                <th scope="col">Owner</th>
                <th scope="col">Plan</th>
                <th scope="col">Status</th>
                <th scope="col">Renews</th>
                <th scope="col">Auto-renew</th>
                <th scope="col">Bought</th>
              </tr>
            </thead>
            <tbody>
              {nums.map((n) => (
                <tr key={n.id}>
                  <td className={`t-mono ${s.nowrap}`}>{formatPhone(n.phone_e164)}</td>
                  <td><Link className="link-inline" href={`/admin/users/${n.user_id}`}>{name.get(n.user_id) ?? "Open"}</Link></td>
                  <td>{countryName(n.country)}, {n.plan === "sms" ? "SMS only" : "SMS and calls"}</td>
                  <td>
                    <Badge tone={n.status === "active" ? "success" : n.status === "grace" ? "warning" : "neutral"}>
                      {n.status === "grace" ? "Renewal failed" : n.status === "active" ? "Active" : "Released"}
                    </Badge>
                  </td>
                  <td className={s.nowrap}>{n.status === "released" ? "–" : formatDay(n.renews_at)}</td>
                  <td>{n.auto_renew ? "On" : "Off"}</td>
                  <td className={s.nowrap}>{formatDay(n.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No numbers match" />
      )}
      <Pager path="/admin/numbers" page={page} total={count ?? 0} perPage={PER_PAGE} keep={{ status, q: search }} />
    </>
  );
}
