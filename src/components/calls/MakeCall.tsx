"use client";

import { useRef, useState } from "react";
import { usePhone } from "./PhoneProvider";
import { PhoneStatus } from "./PhoneStatus";
import { formatPhone } from "@/lib/format";
import s from "./calls.module.css";

const KEYS: { d: string; sub: string }[] = [
  { d: "1", sub: "" }, { d: "2", sub: "ABC" }, { d: "3", sub: "DEF" },
  { d: "4", sub: "GHI" }, { d: "5", sub: "JKL" }, { d: "6", sub: "MNO" },
  { d: "7", sub: "PQRS" }, { d: "8", sub: "TUV" }, { d: "9", sub: "WXYZ" },
  { d: "*", sub: "" }, { d: "0", sub: "+" }, { d: "#", sub: "" },
];

/**
 * Turn what was dialled into E.164. Accepts +…, 00…, Nigerian local (0803…),
 * and 10-digit numbers for US/Canada when calling from a US or Canadian number.
 */
export function toE164(raw: string, numberCountry: string): string | null {
  const t = raw.replace(/[^\d+]/g, "");
  let e = t;
  if (t.startsWith("+")) e = "+" + t.slice(1).replace(/\+/g, "");
  else if (t.startsWith("00")) e = "+" + t.slice(2);
  else if (/^0[789]\d{9}$/.test(t)) e = "+234" + t.slice(1); // Nigerian mobile, e.g. 0803 123 4567
  else if (/^\d{10}$/.test(t) && (numberCountry === "US" || numberCountry === "CA")) e = "+1" + t;
  else if (/^1\d{10}$/.test(t)) e = "+" + t;
  else return null;
  return /^\+[1-9]\d{7,14}$/.test(e) ? e : null;
}

const PhoneGlyph = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
  </svg>
);
const BackGlyph = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
    <line x1="18" y1="9" x2="12" y2="15" />
    <line x1="12" y1="9" x2="18" y2="15" />
  </svg>
);

export function MakeCall({
  numberId,
  numberCountry,
  countryLabel,
  priceNote,
  initialTo = "",
}: {
  numberId: string;
  numberCountry: string;
  countryLabel: string;
  priceNote: string;
  initialTo?: string;
}) {
  const phone = usePhone();
  const [to, setTo] = useState(initialTo);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const hold = useRef<{ timer?: ReturnType<typeof setTimeout>; plus: boolean }>({ plus: false });

  const live = phone?.call?.state === "active" ? phone.call : null;
  const e164 = toE164(to, numberCountry);

  function edit(next: string) {
    setTo(next);
    setError(null);
    setPlaced(false);
  }

  function press(d: string) {
    if (live) live.dtmf?.(d); // tones for automated menus during a call
    else edit(to + d);
  }

  // Hold 0 for “+”, like a phone.
  function zeroDown() {
    hold.current.plus = false;
    hold.current.timer = setTimeout(() => {
      hold.current.plus = true;
      if (!live) edit(to + "+");
    }, 500);
  }
  function zeroUp() {
    clearTimeout(hold.current.timer);
    if (!hold.current.plus) press("0");
  }

  async function call() {
    if (!e164) {
      setError("Enter the full number, e.g. +1 212 555 0199 or 0803 123 4567.");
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
    const err = await phone.placeCall(numberId, e164);
    setBusy(false);
    if (err) setError(err);
    else setPlaced(true);
  }

  const hint = error ?? (placed ? "Connecting. The call starts in your browser in a moment." : live ? "On a call. The keypad sends tones, e.g. to press 1 in a menu." : to && e164 && e164.replace(/\D/g, "") !== to.replace(/\D/g, "") ? `Calls ${formatPhone(e164)}` : "");

  return (
    <div className="stack-4">
      <PhoneStatus />
      <form
        className={s.dialer}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          call();
        }}
      >
        <div className={s.display}>
          <label htmlFor="call-to" className="sr-only">
            Number to call
          </label>
          <input
            ref={input}
            id="call-to"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            className={s.displayInput}
            placeholder="Enter a number"
            value={to}
            onChange={(e) => edit(e.target.value.replace(/[^\d+*#\s()-]/g, ""))}
            aria-invalid={error ? true : undefined}
            aria-describedby="call-hint"
          />
          {to ? (
            <button
              type="button"
              className={s.backspace}
              aria-label="Delete last digit"
              onClick={() => edit(to.slice(0, -1))}
            >
              <BackGlyph />
            </button>
          ) : null}
        </div>
        <p id="call-hint" role={error ? "alert" : "status"} className={`t-small ${error ? "c-danger" : "c-secondary"} ${s.dialHint}`}>
          {hint}
        </p>

        <div className={s.keypad} role="group" aria-label="Keypad">
          {KEYS.map((k) => (
            <button
              key={k.d}
              type="button"
              className={s.key}
              aria-label={k.d === "0" ? "0, hold for plus" : k.d === "*" ? "Star" : k.d === "#" ? "Hash" : k.d}
              {...(k.d === "0"
                ? { onPointerDown: zeroDown, onPointerUp: zeroUp, onPointerLeave: () => clearTimeout(hold.current.timer), onKeyDown: (e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), press("0")) }
                : { onClick: () => press(k.d) })}
            >
              <span className={s.keyDigit}>{k.d}</span>
              <span className={s.keySub} aria-hidden="true">
                {k.sub}
              </span>
            </button>
          ))}
        </div>

        {live ? (
          <button type="button" className={s.hangup} onClick={() => live.hangup()}>
            <PhoneGlyph />
            Hang up
          </button>
        ) : (
          <button type="submit" className={s.callBtn} disabled={busy} aria-busy={busy || undefined}>
            <PhoneGlyph />
            {busy ? "Calling…" : `Call from your ${countryLabel} number`}
          </button>
        )}
      </form>
      <p className="t-small c-secondary">{priceNote}</p>
    </div>
  );
}
