"use client";

import { useActionState } from "react";
import { assignAccountAction, type ActionState } from "@/app/(app)/actions";
import { Checkbox, CopyIcon, Notice, SubmitButton } from "@/components/ui";
import s from "./wallet.module.css";

type Account = { bank_name: string | null; account_name: string | null; account_number: string | null } | null;

export function AccountCard({ account }: { account: Account }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(assignAccountAction, {});
  if (account?.account_number) {
    return (
      <section className="card stack-4" aria-labelledby="acct-title">
        <div className="stack-1">
          <h2 id="acct-title" className="t-h3">Your wallet account number</h2>
          <p className="t-small c-secondary">Transfers from any Nigerian bank usually arrive within 2 minutes. Paystack charges 1%, at most ₦300.</p>
        </div>
        <dl className="kv">
          <div><dt>Bank</dt><dd>{account.bank_name}</dd></div>
          <div><dt>Account name</dt><dd>{account.account_name}</dd></div>
          <div className={s.account}>
            <dt>Account number</dt>
            <dd className="row-2" style={{ flexWrap: "nowrap" }}>
              <span className="t-mono" style={{ fontWeight: 400 }}>{account.account_number}</span>
              <CopyIcon value={account.account_number} label="Copy account number" />
            </dd>
          </div>
        </dl>
      </section>
    );
  }
  return (
    <section className="card stack-4" aria-labelledby="acct-title">
      <div className="stack-1">
        <h2 id="acct-title" className="t-h3">Get a wallet account number</h2>
        <p className="t-small c-secondary">
          A Wema Bank account number just for your wallet. Send money to it any time and it lands in your balance, usually within 2 minutes.
        </p>
      </div>
      <form action={action} className="stack-3">
        <Checkbox
          name="consent"
          label="Create it in my name. Numbunner shares my name, email and phone number with Paystack and Wema Bank to set it up."
          aria-invalid={state.fieldErrors?.consent ? true : undefined}
        />
        {state.fieldErrors?.consent ? <p className="t-small c-danger">{state.fieldErrors.consent}</p> : null}
        {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
        <SubmitButton variant="secondary" full pending={pending}>Create my account number</SubmitButton>
      </form>
    </section>
  );
}
