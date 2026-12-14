"use client";

import { useActionState, useState } from "react";
import { topUpAction, type ActionState } from "@/app/(app)/actions";
import { ChipRadio, Field, Notice, OptionCard, SubmitButton } from "@/components/ui";
import { formatNaira } from "@/lib/money";
import s from "./wallet.module.css";

const PRESETS = [2000, 5000, 10000, 20000];

/** Same schedule as lib/providers/paystack.ts, shown before payment. */
function feeKobo(kobo: number) {
  const flat = kobo < 250000 ? 0 : 10000;
  return Math.min(Math.ceil((kobo * 15) / 1000) + flat, 200000);
}

export function TopUpForm({ hasAccount }: { hasAccount: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(topUpAction, {});
  const [amount, setAmount] = useState("10000");
  const [pay, setPay] = useState<"card" | "bank_transfer" | "ussd">("card");
  const naira = Number(amount.replace(/[₦,\s]/g, ""));
  const valid = Number.isInteger(naira) && naira >= 500;
  const kobo = valid ? naira * 100 : 0;

  return (
    <form action={action} className="stack-4" noValidate>
      <fieldset className="stack-2" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="t-small t-semibold" style={{ marginBottom: "var(--s-2)" }}>Amount</legend>
        <div className={s.chips}>
          {PRESETS.map((p) => (
            <ChipRadio key={p} name="preset" value={p} mono checked={naira === p} onChange={() => setAmount(String(p))}>
              {formatNaira(p * 100)}
            </ChipRadio>
          ))}
        </div>
      </fieldset>
      <Field
        id="amount"
        name="amount"
        label="Or type an amount"
        inputMode="numeric"
        mono
        value={amount ? `₦${Number(amount.replace(/[^\d]/g, "") || 0).toLocaleString("en-NG")}` : ""}
        onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
        error={state.fieldErrors?.amount}
        hint={valid ? `You pay ${formatNaira(kobo + feeKobo(kobo))}, including Paystack’s ${formatNaira(feeKobo(kobo))} fee. Your wallet gets ${formatNaira(kobo)}.` : "At least ₦500."}
      />
      <fieldset className="stack-3" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="t-small t-semibold" style={{ marginBottom: "var(--s-3)" }}>Pay with</legend>
        <OptionCard name="pay" value="card" checked={pay === "card"} onChange={() => setPay("card")}>
          <span className="stack-1" style={{ gap: 0 }}>
            <span className="t-semibold">Debit card</span>
            <span className="t-small c-secondary">Visa, Mastercard or Verve</span>
          </span>
        </OptionCard>
        <OptionCard name="pay" value="bank_transfer" checked={pay === "bank_transfer"} onChange={() => setPay("bank_transfer")}>
          <span className="stack-1" style={{ gap: 0 }}>
            <span className="t-semibold">Bank transfer</span>
            <span className="t-small c-secondary">{hasAccount ? "Or use your wallet account number below, for a lower fee" : "We give you a one-time account number"}</span>
          </span>
        </OptionCard>
        <OptionCard name="pay" value="ussd" checked={pay === "ussd"} onChange={() => setPay("ussd")}>
          <span className="stack-1" style={{ gap: 0 }}>
            <span className="t-semibold">USSD</span>
            <span className="t-small c-secondary">Dial a code from any Nigerian bank</span>
          </span>
        </OptionCard>
      </fieldset>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      <SubmitButton full pending={pending} disabled={!valid}>
        {valid ? `Top up ${formatNaira(kobo)}` : "Enter an amount"}
      </SubmitButton>
    </form>
  );
}
