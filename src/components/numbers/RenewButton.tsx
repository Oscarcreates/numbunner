"use client";

import { useActionState } from "react";
import { renewNumberAction, type ActionState } from "@/app/(app)/actions";
import { Button } from "@/components/ui";

export function RenewButton({ numberId }: { numberId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(renewNumberAction, {});
  return (
    <form action={action} className="stack-1">
      <input type="hidden" name="number_id" value={numberId} />
      <Button type="submit" variant="ghost" loading={pending}>
        Renew for 1 month
      </Button>
      <span role="status" className={`t-small ${state.error ? "c-danger" : "c-success"}`}>
        {state.error ?? (state.ok ? "Renewed. Thanks." : "")}
      </span>
    </form>
  );
}
