import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { formatNaira } from "@/lib/money";
import { formatDay, relativeTime } from "@/lib/format";
import { MIN_PAYOUT_KOBO, REFERRAL_REWARD_KOBO } from "@/lib/referrals";
import { Kpi, PageHead, adminStyles as s } from "@/components/admin/bits";
import { Badge, Empty, Notice, SubmitButton, ui } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";
import { markPayoutPaidAction, rejectPayoutAction } from "../actions";

export const metadata: Metadata = { title: "Referrals" };

const BACK = "/admin/referrals";

export default function ReferralsAdminPage() {
  return (
    <Suspense fallback={<PageSkeleton side={false} />}>
      <Content />
    </Suspense>
  );
}

type PayoutRow = {
  id: string;
  user_id: string;
  amount_kobo: number;
  bank_name: string;
  account_number: string;
  account_name: string;
  status: "requested" | "paid" | "rejected";
  admin_note: string | null;
  bank_reference: string | null;
  created_at: string;
  decided_at: string | null;
};
type Referrer = {
  user_id: string;
  full_name: string;
  referral_code: string;
  signups: number;
  buyers: number;
  earned_kobo: number;
  paid_kobo: number;
  available_kobo: number;
};

async function Content() {
  await requireAdmin();
  const db = admin();
  const [open, recent, referrers, rewards] = await Promise.all([
    db.from("payouts").select("*").eq("status", "requested").order("created_at"),
    db.from("payouts").select("*").neq("status", "requested").order("decided_at", { ascending: false }).limit(20),
    db.rpc("admin_referrers", { p_limit: 50 }),
    db.from("referral_rewards").select("amount_kobo, status"),
  ]);
  if (open.error || referrers.error) {
    return (
      <>
        <PageHead title="Referrals" />
        <Notice tone="warning">
          Run <code className="t-mono">supabase/migrations/20261218000000_referrals.sql</code> in the Supabase SQL Editor to turn on referrals.
        </Notice>
      </>
    );
  }
  const waiting = (open.data ?? []) as PayoutRow[];
  const done = (recent.data ?? []) as PayoutRow[];
  const top = (Array.isArray(referrers.data) ? referrers.data : []) as Referrer[];
  const earned = (rewards.data ?? []).filter((r) => r.status === "earned");
  const earnedTotal = earned.reduce((n, r) => n + Number(r.amount_kobo), 0);
  const waitingTotal = waiting.reduce((n, p) => n + Number(p.amount_kobo), 0);

  // Names on the requesters' profiles, to compare with the bank account name.
  const ids = [...new Set(waiting.map((p) => p.user_id))];
  const { data: profiles } = ids.length ? await db.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const nameOf = new Map((profiles ?? []).map((p) => [p.id as string, p.full_name as string]));

  return (
    <>
      <PageHead
        title="Referrals"
        lead={`People earn ${formatNaira(REFERRAL_REWARD_KOBO)} when someone they referred buys a first monthly number. They can withdraw from ${formatNaira(MIN_PAYOUT_KOBO)}. Pay withdrawals from your bank, then mark them paid here.`}
      />

      <div className={s.kpis}>
        <Kpi label="Rewards earned" value={formatNaira(earnedTotal)} note={`${earned.length} referred buyers`} />
        <Kpi label="Waiting to be paid" value={formatNaira(waitingTotal)} note={`${waiting.length} withdrawal${waiting.length === 1 ? "" : "s"}`} />
      </div>

      <section aria-labelledby="waiting" className={`stack-4 ${s.section}`}>
        <h2 id="waiting" className="t-h2">Withdrawals to pay</h2>
        {waiting.length ? (
          <div className={`card card--flush ${ui.tableWrap}`}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Requested</th>
                  <th scope="col" className={s.num}>Amount</th>
                  <th scope="col">Pay to</th>
                  <th scope="col">Mark paid</th>
                  <th scope="col">Or turn down</th>
                </tr>
              </thead>
              <tbody>
                {waiting.map((p) => {
                  const profileName = nameOf.get(p.user_id) ?? "";
                  const sameName = profileName && p.account_name.toLowerCase().includes(profileName.split(" ")[0]?.toLowerCase() ?? "");
                  return (
                    <tr key={p.id}>
                      <td className={s.nowrap}>
                        <span className="stack-1">
                          <Link className="link-inline" href={`/admin/users/${p.user_id}`}>{profileName || "Open user"}</Link>
                          <span className="t-small c-muted">{relativeTime(p.created_at)}</span>
                        </span>
                      </td>
                      <td className={s.num}>{formatNaira(Number(p.amount_kobo))}</td>
                      <td>
                        <span className="stack-1">
                          <span>{p.account_name}</span>
                          <span className="t-small c-secondary">{p.bank_name}, <span className="t-mono">{p.account_number}</span></span>
                          {sameName ? null : <Badge tone="warning">Name differs from their profile</Badge>}
                        </span>
                      </td>
                      <td>
                        <form action={markPayoutPaidAction} className={s.inline}>
                          <input type="hidden" name="back" value={BACK} />
                          <input type="hidden" name="id" value={p.id} />
                          <label className="sr-only" htmlFor={`ref-${p.id}`}>Transfer reference (optional)</label>
                          <input id={`ref-${p.id}`} name="bank_reference" className={s.input} placeholder="Transfer ref" maxLength={80} />
                          <SubmitButton variant="secondary">Mark paid</SubmitButton>
                        </form>
                      </td>
                      <td>
                        <form action={rejectPayoutAction} className={s.inline}>
                          <input type="hidden" name="back" value={BACK} />
                          <input type="hidden" name="id" value={p.id} />
                          <label className="sr-only" htmlFor={`note-${p.id}`}>Reason they’ll see</label>
                          <input id={`note-${p.id}`} name="note" className={s.input} placeholder="Reason they’ll see" maxLength={200} required />
                          <SubmitButton variant="ghost">Turn down</SubmitButton>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Nothing to pay">New withdrawal requests appear here, and we email you when one comes in.</Empty>
        )}
      </section>

      <section aria-labelledby="top" className={`stack-4 ${s.section}`}>
        <h2 id="top" className="t-h2">Top referrers</h2>
        {top.length ? (
          <div className={`card card--flush ${ui.tableWrap}`}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col" className={s.num}>Signed up</th>
                  <th scope="col" className={s.num}>Bought a number</th>
                  <th scope="col" className={s.num}>Earned</th>
                  <th scope="col" className={s.num}>Paid out</th>
                  <th scope="col" className={s.num}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {top.map((r) => (
                  <tr key={r.user_id}>
                    <td>
                      <span className="stack-1">
                        <Link className="link-inline" href={`/admin/users/${r.user_id}`}>{r.full_name || "Unnamed"}</Link>
                        <span className="t-small c-muted t-mono">{r.referral_code}</span>
                      </span>
                    </td>
                    <td className={s.num}>{Number(r.signups).toLocaleString("en-NG")}</td>
                    <td className={s.num}>{Number(r.buyers).toLocaleString("en-NG")}</td>
                    <td className={s.num}>{formatNaira(Number(r.earned_kobo))}</td>
                    <td className={s.num}>{formatNaira(Number(r.paid_kobo))}</td>
                    <td className={s.num}>{formatNaira(Number(r.available_kobo))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No referrals yet">Once people sign up with someone’s link, the referrers appear here.</Empty>
        )}
      </section>

      {done.length ? (
        <section aria-labelledby="done" className={`stack-4 ${s.section}`}>
          <h2 id="done" className="t-h2">Recent decisions</h2>
          <div className={`card card--flush ${ui.tableWrap}`}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Decided</th>
                  <th scope="col" className={s.num}>Amount</th>
                  <th scope="col">Account</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {done.map((p) => (
                  <tr key={p.id}>
                    <td className={s.nowrap}>{p.decided_at ? formatDay(p.decided_at) : ""}</td>
                    <td className={s.num}>{formatNaira(Number(p.amount_kobo))}</td>
                    <td>{p.account_name}, {p.bank_name}</td>
                    <td>
                      <span className="stack-1">
                        <Badge tone={p.status === "paid" ? "success" : "neutral"}>{p.status === "paid" ? "Paid" : "Turned down"}</Badge>
                        <span className="t-small c-muted">{p.status === "paid" ? p.bank_reference ?? "" : p.admin_note ?? ""}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}
