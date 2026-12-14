"use client";

import { useState } from "react";
import { Button, Field } from "@/components/ui";
import { usePhone } from "./PhoneProvider";
import { PhoneStatus } from "./PhoneStatus";

export function MakeCall({ numberId, countryLabel, priceNote, initialTo = "" }: { numberId: string; countryLabel: string; priceNote: string; initialTo?: string }) {
  const phone = usePhone();
  const [to, setTo] = useState(initialTo);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const clean = to.replace(/[^\d+]/g, "");
    if (!/^\+\d{8,15}$/.test(clean)) {
      setError("Enter the number with its country code, e.g. +1 212 555 0199");
      return;
    }
    if (!phone || phone.status === "off") {
      setError("Calling from the browser isn’t available on this account yet.");
      return;
    }
    if (!phone.ready) {
      setError(phone.status === "connecting" ? "Your browser is still connecting. Try again in a few seconds." : "Your browser isn’t connected for calls. Reload the page and try again.");
      return;
    }
    if (phone.mic !== "granted" && !(await phone.askMic())) {
      setError("Allow your microphone to make calls. Check your browser’s site settings, then try again.");
      return;
    }
    setBusy(true);
    setError(null);
    const err = await phone.placeCall(numberId, clean);
    setBusy(false);
    if (err) setError(err);
    else setPlaced(true);
  }

  return (
    <form onSubmit={submit} className="stack-4" noValidate>
      <PhoneStatus />
      <Field
        id="call-to"
        label="Number to call"
        type="tel"
        mono
        placeholder="+1 212 555 0199"
        value={to}
        onChange={(e) => {
          setTo(e.target.value);
          setPlaced(false);
        }}
        error={error ?? undefined}
        hint={priceNote}
      />
      <Button type="submit" variant="secondary" full loading={busy} loadingLabel="Calling…">
        Call from your {countryLabel} number
      </Button>
      <p role="status" className="t-small c-secondary">
        {placed ? "Connecting. The call will start in your browser in a moment." : ""}
      </p>
    </form>
  );
}
