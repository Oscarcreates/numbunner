"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { sendTextAction, type ActionState } from "@/app/(app)/actions";
import { Field, Notice, SubmitButton } from "@/components/ui";
import { formatNaira } from "@/lib/money";
import { SMS_MAX_PARTS, smsParts } from "@/lib/sms";
import s from "./numbers.module.css";

/** Compose box for Canadian numbers. The sent text shows up in the list below through Realtime. */
export function SendText({ numberId, priceKobo, us, to, onTo, textRef }: {
  numberId: string;
  priceKobo: number;
  /** Texts to US numbers allowed for this person (admins during the US delivery test). */
  us?: boolean;
  to: string;
  onTo: (v: string) => void;
  textRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(sendTextAction, {});
  const [text, setText] = useState("");
  const done = useRef<ActionState | null>(null);
  useEffect(() => {
    // Clear the message once it's sent; keep the number for the next one.
    if (state.ok && done.current !== state) {
      done.current = state;
      setText("");
    }
  }, [state]);

  const { parts, left, unicode } = smsParts(text.trim());
  const tooLong = parts > SMS_MAX_PARTS;
  const price = Math.max(parts, 1) * priceKobo;
  const counter = !text.trim()
    ? `Up to ${unicode ? 70 : 160} characters is one text, ${formatNaira(priceKobo)}.`
    : tooLong
      ? `Too long: ${parts} texts. Keep it to ${SMS_MAX_PARTS}.`
      : `${parts} text${parts === 1 ? "" : "s"}, ${formatNaira(price)}. ${left} character${left === 1 ? "" : "s"} left${parts > 1 ? " in the last one" : ""}${unicode ? " (emoji and some symbols use more space)" : ""}.`;

  return (
    <form action={action} className={`stack-4 ${s.compose}`} aria-labelledby="send-title">
      <h2 id="send-title" className="t-h3">Send a text</h2>
      <input type="hidden" name="number_id" value={numberId} />
      <Field
        id="sms-to"
        name="to"
        label="To"
        inputMode="tel"
        autoComplete="off"
        placeholder="416 555 0142"
        value={to}
        onChange={(e) => onTo(e.target.value)}
        error={state.fieldErrors?.to}
        hint={state.fieldErrors?.to ? undefined : us ? "Canadian or US numbers. US texts are being tested, so check each one shows Delivered." : "Canadian numbers only for now."}
        required
      />
      <div className="stack-2">
        <label htmlFor="sms-text" className="t-small t-semibold">Message</label>
        <textarea
          ref={textRef}
          id="sms-text"
          name="text"
          className={s.textarea}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={state.fieldErrors?.text || tooLong ? true : undefined}
          aria-describedby="sms-count"
          maxLength={1200}
          required
        />
        <p id="sms-count" className={`t-small ${tooLong || state.fieldErrors?.text ? "c-danger" : "c-secondary"}`} aria-live="polite">
          {state.fieldErrors?.text ?? counter}
        </p>
      </div>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      <div>
        <SubmitButton pending={pending} disabled={!text.trim() || tooLong} loadingLabel="Sending…">
          {`Send for ${formatNaira(price)}`}
        </SubmitButton>
      </div>
      <p className="t-small c-secondary">
        Charged from your wallet when you send. If the text can’t be delivered, we refund it. Don’t send marketing or bulk texts.
      </p>
    </form>
  );
}
