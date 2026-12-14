"use client";

import { useActionState, useRef } from "react";
import { updateNumberSettingsAction, type ActionState } from "@/app/(app)/actions";
import { Switch } from "@/components/ui";

export function NumberSettingsForm({ numberId, autoRenew, renewsOn }: { numberId: string; autoRenew: boolean; renewsOn: string }) {
  const [state, action] = useActionState<ActionState, FormData>(updateNumberSettingsAction, {});
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={action} className="stack-4" style={{ maxWidth: "40rem" }}>
      <input type="hidden" name="number_id" value={numberId} />
      <input type="hidden" name="auto_renew_present" value="1" />
      <Switch
        name="auto_renew"
        label="Renew automatically"
        description={`We charge your wallet on ${renewsOn}. If it’s short, you get 3 days to top up before the number is released.`}
        defaultChecked={autoRenew}
        onChange={() => form.current?.requestSubmit()}
      />
      <p role="status" className={`t-small ${state.error ? "c-danger" : "c-success"}`}>
        {state.error ?? state.message ?? ""}
      </p>
    </form>
  );
}
