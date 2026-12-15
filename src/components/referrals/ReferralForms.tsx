"use client";

import { useActionState, useState } from "react";
import { requestPayoutAction, saveBankAction } from "@/app/(app)/referrals/actions";
import type { ActionState } from "@/app/(app)/actions";
import { Button, CopyText, Field, Notice, SubmitButton, ui } from "@/components/ui";
import type { PayoutAccount } from "@/lib/referrals";
import s from "./referrals.module.css";

export function ShareLink({ link, rewardText }: { link: string; rewardText: string }) {
  const message = `I use Numbunner for foreign numbers and SMS codes, paid in naira. Sign up with my link: ${link}`;
  return (
    <div className="stack-3">
      <label htmlFor="ref-link" className="t-small t-semibold">
        Your referral link
      </label>
      <div className={s.linkRow}>
        <input id="ref-link" className={`${ui.control} t-mono`} value={link} readOnly onFocus={(e) => e.currentTarget.select()} />
        <CopyText value={link} variant="primary">
          Copy link
        </CopyText>
      </div>
      <div className={s.shareRow}>
        <a className="link-inline" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
          Share on WhatsApp
        </a>
        <a className="link-inline" href={`https://x.com/intent/post?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
          Share on X
        </a>
      </div>
      <p className="t-small c-secondary">{rewardText}</p>
    </div>
  );
}

export function BankForm({ banks, account, locked }: { banks: { name: string; code: string }[]; account: PayoutAccount | null; locked: boolean }) {
  const [editing, setEditing] = useState(!account);
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, form) => {
    const result = await saveBankAction(prev, form);
    if (result.ok) setEditing(false);
    return result;
  }, {});

  if (account && !editing) {
    return (
      <div className="stack-3">
        <dl className="kv">
          <div><dt>Name</dt><dd>{account.account_name}</dd></div>
          <div><dt>Bank</dt><dd>{account.bank_name}</dd></div>
          <div><dt>Account number</dt><dd className="t-mono">{account.account_number}</dd></div>
        </dl>
        {state.message ? <Notice tone="success">{state.message}</Notice> : null}
        {locked ? (
          <p className="t-small c-secondary">You can change the account once your withdrawal in progress is paid.</p>
        ) : (
          <div>
            <Button onClick={() => setEditing(true)}>Change bank account</Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <form action={action} className="stack-4">
      {!banks.length ? <Notice tone="warning">We couldn’t load the list of banks. Reload the page in a minute.</Notice> : null}
      <div className="stack-2">
        <label htmlFor="bank_code" className="t-small t-semibold">
          Bank
        </label>
        <select
          id="bank_code"
          name="bank_code"
          className={ui.control}
          defaultValue={account?.bank_code ?? ""}
          required
          aria-invalid={state.fieldErrors?.bank_code ? true : undefined}
          aria-describedby={state.fieldErrors?.bank_code ? "bank_code-error" : undefined}
        >
          <option value="" disabled>
            Choose your bank
          </option>
          {banks.map((b) => (
            <option key={b.code} value={b.code}>
              {b.name}
            </option>
          ))}
        </select>
        {state.fieldErrors?.bank_code ? (
          <p id="bank_code-error" className="t-small c-danger">
            {state.fieldErrors.bank_code}
          </p>
        ) : null}
      </div>
      <Field
        id="account_number"
        name="account_number"
        label="Account number"
        inputMode="numeric"
        autoComplete="off"
        maxLength={10}
        placeholder="10 digits"
        defaultValue={account?.account_number ?? ""}
        error={state.fieldErrors?.account_number}
        hint="We check the name on the account with your bank before saving."
        mono
        required
      />
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      <div className={s.actions}>
        <SubmitButton variant="secondary" pending={pending}>
          Check and save account
        </SubmitButton>
        {account ? (
          <Button variant="ghost" onClick={() => setEditing(false)}>
            Keep the current account
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function WithdrawForm({ availableText, disabled }: { availableText: string; disabled: boolean }) {
  const [state, action, pending] = useActionState<ActionState>(requestPayoutAction, {});
  return (
    <form action={action} className="stack-3">
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {state.message ? <Notice tone="success">{state.message}</Notice> : null}
      <div>
        <SubmitButton variant="secondary" pending={pending} disabled={disabled}>
          {disabled ? "Withdraw" : `Withdraw ${availableText}`}
        </SubmitButton>
      </div>
    </form>
  );
}
