import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge, Empty, Stat, type Tone } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";
import { BankForm, ShareLink, WithdrawForm } from "@/components/referrals/ReferralForms";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { formatNaira } from "@/lib/money";
import { formatDay } from "@/lib/format";
import { getBanks, myReferralData, MIN_PAYOUT_KOBO, REFERRAL_REWARD_KOBO, type Payout } from "@/lib/referrals";
import s from "@/components/referrals/referrals.module.css";

export const metadata: Metadata = { title: "Refer and earn" };

const REWARD = formatNaira(REFERRAL_REWARD_KOBO);

export default function ReferralsPage() {
  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__text">
          <h1 className="t-h1">
            Earn <span className="highlight">{REWARD}</span> for every friend who gets a number
          </h1>
          <p className="c-secondary">
            Share your link. When someone signs up with it and buys their first monthly number, you earn {REWARD} in cash, paid to your
            bank account.
          </p>
        </div>
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <Content />
      </Suspense>
    </div>
  );
}

const PAYOUT_STATUS: Record<Payout["status"], { label: string; tone: Tone }> = {
  requested: { label: "In progress", tone: "info" },
  paid: { label: "Paid", tone: "success" },
  rejected: { label: "Not paid", tone: "neutral" },
};

async function Content() {
  const user = await requireUser("/referrals");
  const [data, banks] = await Promise.all([myReferralData(user.id), getBanks().catch(() => [])]);
  const link = data.code ? `${env().APP_URL.replace(/\/$/, "")}/r/${data.code}` : null;
  const buyers = data.friends.filter((f) => f.reward_status === "earned").length;
  const available = Math.max(0, data.availableKobo);
  const canWithdraw = available >= MIN_PAYOUT_KOBO && !data.pending && Boolean(data.account);

  let withdrawNote = `You can withdraw once you have ${formatNaira(MIN_PAYOUT_KOBO)}.`;
  if (data.pending) withdrawNote = `Your withdrawal of ${formatNaira(data.pending.amount_kobo)} is in progress. We usually pay within 2 working days.`;
  else if (available >= MIN_PAYOUT_KOBO && !data.account) withdrawNote = "Add the bank account to pay into, then withdraw.";
  else if (available >= MIN_PAYOUT_KOBO) withdrawNote = `We’ll send it to ${data.account!.account_name}, ${data.account!.bank_name}.`;

  return (
    <div className="split">
      <div className="stack-5">
        <section className="card stack-4" aria-labelledby="share">
          <h2 id="share" className="t-h3">Share your link</h2>
          {link ? (
            <ShareLink link={link} rewardText={`You earn ${REWARD} once for each person, when their first monthly number purchase goes through.`} />
          ) : (
            <p className="c-secondary">Your link is being set up. Reload the page in a minute.</p>
          )}
        </section>

        <section className="card stack-4" aria-labelledby="friends">
          <h2 id="friends" className="t-h3">People you’ve referred</h2>
          {data.friends.length ? (
            <ul className={s.friends}>
              {data.friends.map((f, i) => (
                <li key={`${f.joined_at}-${i}`}>
                  <span className="stack-1" style={{ gap: 0 }}>
                    <span className="t-semibold">{f.name || "New member"}</span>
                    <span className="t-small c-secondary">Joined {formatDay(f.joined_at)}</span>
                  </span>
                  {f.reward_status === "earned" ? (
                    <Badge tone="success">Earned {formatNaira(f.reward_kobo ?? 0)}</Badge>
                  ) : f.reward_status === "reversed" ? (
                    <Badge tone="neutral">Purchase refunded</Badge>
                  ) : (
                    <Badge tone="neutral">No number yet</Badge>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No one yet">When someone signs up with your link, they’ll appear here.</Empty>
          )}
        </section>

        {data.payouts.length ? (
          <section className="card stack-4" aria-labelledby="payouts">
            <h2 id="payouts" className="t-h3">Withdrawals</h2>
            <ul className={s.friends}>
              {data.payouts.map((p) => (
                <li key={p.id}>
                  <span className="stack-1" style={{ gap: 0 }}>
                    <span className="t-semibold">{formatNaira(p.amount_kobo)}</span>
                    <span className="t-small c-secondary">
                      {formatDay(p.created_at)} to {p.bank_name} {p.account_number.slice(-4).padStart(p.account_number.length, "•")}
                      {p.status === "rejected" && p.admin_note ? `. ${p.admin_note}` : ""}
                    </span>
                  </span>
                  <Badge tone={PAYOUT_STATUS[p.status].tone}>{PAYOUT_STATUS[p.status].label}</Badge>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <div className="stack-5">
        <section className="card card--raised stack-4" aria-labelledby="earnings">
          <h2 id="earnings" className="t-h3">Your earnings</h2>
          <div className={s.stats}>
            <Stat label="Signed up" value={data.friends.length.toLocaleString("en-NG")} />
            <Stat label="Bought a number" value={buyers.toLocaleString("en-NG")} />
            <Stat label="Earned in total" value={formatNaira(data.earnedKobo)} />
            <Stat label="Ready to withdraw" value={formatNaira(available)} />
          </div>
          <p className="t-small c-secondary">{withdrawNote}</p>
          <WithdrawForm availableText={formatNaira(available)} disabled={!canWithdraw} />
          {data.paidKobo > 0 ? <p className="t-small c-secondary">Paid to you so far: {formatNaira(data.paidKobo)}.</p> : null}
        </section>

        <section className="card stack-4" aria-labelledby="bank">
          <h2 id="bank" className="t-h3">Where we pay you</h2>
          <BankForm banks={banks} account={data.account} locked={Boolean(data.pending)} />
        </section>
      </div>
    </div>
  );
}
