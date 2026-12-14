import type { Metadata } from "next";
import { Suspense } from "react";
import { Transactions } from "@/components/wallet/Transactions";
import { TopUpForm } from "@/components/wallet/TopUpForm";
import { AccountCard } from "@/components/wallet/AccountCard";
import { PageSkeleton } from "@/components/PageSkeleton";
import { requireUser } from "@/lib/auth";
import { myBalance, myNumbers, myTransactions } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import { planPrice } from "@/lib/numbers-service";
import { formatNaira } from "@/lib/money";
import { countryName } from "@/lib/catalog";
import s from "@/components/wallet/wallet.module.css";

export const metadata: Metadata = { title: "Wallet" };

export default function WalletPage() {
  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__text">
          <h1 className="t-h1">Wallet</h1>
          <p className="c-secondary">Top up once and renew numbers without paying each time.</p>
        </div>
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <Content />
      </Suspense>
    </div>
  );
}

const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

async function Content() {
  const user = await requireUser("/wallet");
  const supabase = await createClient();
  const [balance, txs, numbers, { data: account }] = await Promise.all([
    myBalance(),
    myTransactions(),
    myNumbers(),
    supabase.from("payment_accounts").select("bank_name, account_name, account_number").eq("user_id", user.id).maybeSingle(),
  ]);
  let note = "Use your balance for Quick OTP, new numbers and renewals.";
  if (numbers.length) {
    const main = numbers[0];
    const plan = await planPrice(main.country, main.plan);
    if (plan) {
      const months = Math.floor(balance / plan.price_kobo);
      const label = main.country === "US" ? "US" : main.country === "GB" ? "UK" : countryName(main.country);
      note = months
        ? `Enough for about ${COUNT[months] ?? months} month${months === 1 ? "" : "s"} of your ${label} number.`
        : `Your ${label} number needs ${formatNaira(plan.price_kobo)} to renew.`;
    }
  }

  return (
    <div className="split">
      <div className="stack-6">
        <section className={s.balance} aria-labelledby="balance-label">
          <p id="balance-label" className={`t-small ${s.muted}`}>Available balance</p>
          <p className={s.balanceValue}>{formatNaira(balance)}</p>
          <p className={`t-small ${s.muted}`}>{note}</p>
        </section>
        <Transactions items={txs} />
      </div>
      <div className="stack-5">
        <section id="top-up" className="card card--raised stack-4" aria-labelledby="top-up-title">
          <h2 id="top-up-title" className="t-h3">Top up your wallet</h2>
          <TopUpForm hasAccount={Boolean(account?.account_number)} />
        </section>
        <AccountCard account={account as { bank_name: string | null; account_name: string | null; account_number: string | null } | null} />
      </div>
    </div>
  );
}
