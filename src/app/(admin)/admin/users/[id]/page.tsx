import type { Metadata } from "next";
import crypto from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { formatNaira } from "@/lib/money";
import { formatDay, formatTime, formatPhone, relativeTime } from "@/lib/format";
import { serviceName, countryName } from "@/lib/catalog";
import type { NumberRow, OtpOrder, Profile, WalletTx } from "@/lib/types";
import { Kpi, PageHead, adminStyles as s } from "@/components/admin/bits";
import { Badge, Empty, SubmitButton, ui } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";
import { adjustWalletAction, setAdminAction } from "../../actions";

export const metadata: Metadata = { title: "User" };

const when = (iso: string) => `${formatDay(iso)}, ${formatTime(iso)}`;
const STATUS_TONE = { received: "success", waiting: "info", refunded: "neutral", cancelled: "neutral", expired: "neutral" } as const;

export default function UserPage(props: PageProps<"/admin/users/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton side={false} />}>
      <Content params={props.params} />
    </Suspense>
  );
}

async function Content({ params }: { params: PageProps<"/admin/users/[id]">["params"] }) {
  const me = await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = admin();

  const [{ data: profile }, authUser, { data: wallet }, { data: isAdminRow }, { data: nums }, { data: orders }, { data: txs }, { data: account }] = await Promise.all([
    db.from("profiles").select("*").eq("id", id).maybeSingle<Profile>(),
    db.auth.admin.getUserById(id),
    db.from("wallets").select("balance_kobo").eq("user_id", id).maybeSingle<{ balance_kobo: number }>(),
    db.from("admins").select("user_id").eq("user_id", id).maybeSingle(),
    db.from("numbers").select("*").eq("user_id", id).order("created_at", { ascending: false }),
    db.from("otp_orders").select("*").eq("user_id", id).order("created_at", { ascending: false }).limit(25),
    db.from("wallet_transactions").select("*").eq("user_id", id).order("created_at", { ascending: false }).limit(30),
    db.from("payment_accounts").select("account_number, bank_name").eq("user_id", id).maybeSingle<{ account_number: string | null; bank_name: string | null }>(),
  ]);
  if (!profile) notFound();
  const email = authUser.data.user?.email ?? "No email";
  const lastSignIn = authUser.data.user?.last_sign_in_at ?? null;
  const { data: spentRows } = await db.from("sales").select("revenue_kobo").eq("user_id", id).is("refunded_at", null);
  const spent = (spentRows ?? []).reduce((a, r) => a + Number(r.revenue_kobo), 0);
  const back = `/admin/users/${id}`;
  const isSelf = me.id === id;

  return (
    <>
      <p className="t-small"><Link className="link" href="/admin/users">All users</Link></p>
      <PageHead title={profile.full_name || "No name"} lead={`${email}${profile.phone ? `, ${profile.phone}` : ""}`}>
        {isAdminRow ? <Badge tone="info">Admin</Badge> : null}
      </PageHead>

      <div className={s.kpis}>
        <Kpi label="Wallet balance" value={formatNaira(Number(wallet?.balance_kobo ?? 0))} />
        <Kpi label="Spent in total" value={formatNaira(spent)} note="Refunds excluded" />
        <Kpi label="Joined" value={formatDay(profile.created_at)} note={lastSignIn ? `Last signed in ${relativeTime(lastSignIn).toLowerCase()}` : "Never signed in"} />
        <Kpi label="Bank transfer account" value={account?.account_number ?? "None"} note={account?.bank_name ?? undefined} />
      </div>

      <div className={s.twoCol}>
        <section aria-labelledby="adjust" className="card stack-4">
          <h2 id="adjust" className="t-h3">Correct the wallet</h2>
          <p className="t-small c-secondary">Use this to fix a payment that didn’t arrive or to remove a mistaken credit. They see your reason in their transactions.</p>
          <form action={adjustWalletAction} className="stack-3">
            <input type="hidden" name="back" value={back} />
            <input type="hidden" name="userId" value={id} />
            <input type="hidden" name="ref" value={crypto.randomBytes(16).toString("hex")} />
            <div className={s.inline}>
              <label className="sr-only" htmlFor="direction">Add or remove</label>
              <select id="direction" name="direction" className={s.input} defaultValue="credit">
                <option value="credit">Add</option>
                <option value="debit">Remove</option>
              </select>
              <label className="sr-only" htmlFor="amount">Amount in naira</label>
              <input id="amount" name="amount" className={s.input} inputMode="decimal" placeholder="₦" required />
            </div>
            <label className="sr-only" htmlFor="note">Reason</label>
            <input id="note" name="note" className={s.inputSearch} placeholder="Reason, e.g. Card payment of 12 Dec" required minLength={4} maxLength={140} />
            <div><SubmitButton variant="secondary">Update wallet</SubmitButton></div>
          </form>
        </section>

        <section aria-labelledby="access" className="card stack-4">
          <h2 id="access" className="t-h3">Admin access</h2>
          <p className="t-small c-secondary">
            {isAdminRow ? "This person can open the admin and change prices, refunds and wallets." : "Admins can change prices, refund orders and correct wallets."}
          </p>
          {isSelf && isAdminRow ? (
            <p className="t-small c-muted">You can’t remove your own access. Ask another admin.</p>
          ) : (
            <form action={setAdminAction}>
              <input type="hidden" name="back" value={back} />
              <input type="hidden" name="userId" value={id} />
              <input type="hidden" name="make" value={isAdminRow ? "0" : "1"} />
              <SubmitButton variant="secondary">{isAdminRow ? "Remove admin access" : "Make admin"}</SubmitButton>
            </form>
          )}
        </section>
      </div>

      <section aria-labelledby="u-numbers" className="stack-4">
        <h2 id="u-numbers" className="t-h3">Numbers</h2>
        {nums?.length ? (
          <div className={`card card--flush ${ui.tableWrap}`}>
            <table className={ui.table}>
              <thead><tr><th scope="col">Number</th><th scope="col">Plan</th><th scope="col">Status</th><th scope="col">Renews</th><th scope="col">Bought</th></tr></thead>
              <tbody>
                {(nums as NumberRow[]).map((n) => (
                  <tr key={n.id}>
                    <td className="t-mono">{formatPhone(n.phone_e164)}</td>
                    <td>{countryName(n.country)}, {n.plan === "sms" ? "SMS only" : "SMS and calls"}</td>
                    <td><Badge tone={n.status === "active" ? "success" : n.status === "grace" ? "warning" : "neutral"}>{n.status === "grace" ? "Renewal failed" : n.status === "active" ? "Active" : "Released"}</Badge></td>
                    <td className={s.nowrap}>{n.status === "released" ? "–" : formatDay(n.renews_at)}</td>
                    <td className={s.nowrap}>{formatDay(n.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No numbers" />
        )}
      </section>

      <section aria-labelledby="u-orders" className="stack-4">
        <h2 id="u-orders" className="t-h3">Quick OTP orders</h2>
        {orders?.length ? (
          <div className={`card card--flush ${ui.tableWrap}`}>
            <table className={ui.table}>
              <thead><tr><th scope="col">Time</th><th scope="col">App and country</th><th scope="col">Status</th><th scope="col">Code</th><th scope="col" className={s.num}>Price</th></tr></thead>
              <tbody>
                {(orders as OtpOrder[]).map((o) => (
                  <tr key={o.id}>
                    <td className={s.nowrap}>{when(o.created_at)}</td>
                    <td>{serviceName(o.service)}, {countryName(o.country)}</td>
                    <td><span className="row-2"><Badge tone={STATUS_TONE[o.status]}>{o.status[0].toUpperCase() + o.status.slice(1)}</Badge>{o.reported_at && o.status !== "refunded" ? <Badge tone="warning">Reported</Badge> : null}</span></td>
                    <td className="t-mono">{o.code ?? "–"}</td>
                    <td className={s.num}>{formatNaira(Number(o.price_kobo))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No Quick OTP orders" />
        )}
      </section>

      <section aria-labelledby="u-tx" className="stack-4">
        <h2 id="u-tx" className="t-h3">Wallet history</h2>
        {txs?.length ? (
          <div className={`card card--flush ${ui.tableWrap}`}>
            <table className={ui.table}>
              <thead><tr><th scope="col">Time</th><th scope="col">What</th><th scope="col">How</th><th scope="col" className={s.num}>Amount</th></tr></thead>
              <tbody>
                {(txs as WalletTx[]).map((t) => (
                  <tr key={t.id}>
                    <td className={s.nowrap}>{when(t.created_at)}</td>
                    <td><span className="row-2">{t.description}{t.status !== "done" ? <Badge tone={t.status === "failed" ? "danger" : "warning"}>{t.status === "failed" ? "Failed" : "Pending"}</Badge> : null}</span></td>
                    <td>{t.method ?? "–"}</td>
                    <td className={s.num}>{formatNaira(Number(t.amount_kobo), { sign: true })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No wallet activity" />
        )}
      </section>
    </>
  );
}
