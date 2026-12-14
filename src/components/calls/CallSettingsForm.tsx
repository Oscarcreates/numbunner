"use client";

import { useActionState, useRef } from "react";
import { updateNumberSettingsAction, type ActionState } from "@/app/(app)/actions";
import { Field, Switch } from "@/components/ui";

/** Saves as soon as a switch changes, and when the forwarding number loses focus. */
export function CallSettingsForm({
  numberId,
  browserAnswer,
  forwardTo,
  voicemail,
  forwardPriceNote,
}: {
  numberId: string;
  browserAnswer: boolean;
  forwardTo: string | null;
  voicemail: boolean;
  forwardPriceNote: string;
}) {
  const [state, action] = useActionState<ActionState, FormData>(updateNumberSettingsAction, {});
  const form = useRef<HTMLFormElement>(null);
  const save = () => form.current?.requestSubmit();
  const local = forwardTo ? `0${forwardTo.replace(/^\+234/, "")}` : "";

  return (
    <form ref={form} action={action} className="stack-4">
      <input type="hidden" name="number_id" value={numberId} />
      <input type="hidden" name="browser_answer_present" value="1" />
      <input type="hidden" name="voicemail_present" value="1" />
      <Switch name="browser_answer" label="Answer in your browser" description="Calls ring here while you’re signed in." defaultChecked={browserAnswer} onChange={save} />
      <Switch name="forward_enabled" label="Forward to your phone" description="When you’re not signed in." defaultChecked={Boolean(forwardTo)} onChange={save} />
      <Field
        id="forward_to"
        name="forward_to"
        type="tel"
        inputMode="numeric"
        label="Forward calls to"
        placeholder="0803 555 0192"
        mono
        defaultValue={local}
        onBlur={save}
        error={state.fieldErrors?.forward_to}
      />
      <Switch name="voicemail" label="Voicemail" description="Record a message when you don’t answer." defaultChecked={voicemail} onChange={save} />
      <p className="t-small c-secondary">{forwardPriceNote}</p>
      <p role="status" className={`t-small ${state.error ? "c-danger" : "c-success"}`}>
        {state.error ?? state.message ?? ""}
      </p>
    </form>
  );
}
