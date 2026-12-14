"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { cancelOtpAction, swapOtpAction, reportOtpAction, type ActionState } from "@/app/(app)/actions";
import { Button, ButtonLink, CopyText, Icon, Notice, SubmitButton, ui } from "@/components/ui";
import { formatNaira } from "@/lib/money";
import { formatPhone, formatTime, spaceCode } from "@/lib/format";
import type { OtpOrder } from "@/lib/types";
import s from "./otp.module.css";

type Props = {
  initial: OtpOrder;
  app: string;
  country: string;
  windowMinutes: number;
  monthlyFromKobo: number | null;
};

const mmss = (ms: number) => {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

/** Polls our own API (never the provider) every 5 seconds while waiting. */
function useOrder(initial: OtpOrder) {
  const [order, setOrder] = useState(initial);
  const router = useRouter();
  useEffect(() => {
    if (order.status !== "waiting") return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/otp/${order.id}`, { cache: "no-store" });
        if (res.ok && !stop) {
          const next = (await res.json()) as OtpOrder;
          setOrder(next);
          if (next.status !== "waiting") router.refresh();
        }
      } catch {
        /* keep polling */
      }
    };
    const t = setInterval(tick, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [order.id, order.status, router]);
  return order;
}

export function OtpOrderView(props: Props) {
  const order = useOrder(props.initial);
  if (order.status === "waiting") return <Waiting {...props} order={order} />;
  if (order.status === "received") return <Received {...props} order={order} />;
  return <Refunded {...props} order={order} />;
}

function Waiting({ order, app, country, windowMinutes }: Props & { order: OtpOrder }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const [cancelState, cancel, cancelling] = useActionState<ActionState, FormData>(cancelOtpAction, {});
  const [swapState, swap, swapping] = useActionState<ActionState, FormData>(swapOtpAction, {});
  const router = useRouter();
  // After a cancel or a swap, reload the server data (the page re-keys this view on the new state).
  useEffect(() => {
    if (cancelState.ok || swapState.ok) router.refresh();
  }, [cancelState, swapState, router]);

  const left = new Date(order.expires_at).getTime() - now;
  const total = windowMinutes * 60_000;
  const elapsed = Math.min(1, Math.max(0, 1 - left / total));

  return (
    <div className="split">
      <section className="card card--panel stack-5" aria-labelledby="waiting-number">
        <div className={s.numberRow}>
          <div className="stack-1">
            <p id="waiting-number" className="t-small c-secondary">Your number</p>
            <p className="t-mono-l">{order.phone_e164 ? formatPhone(order.phone_e164) : "Getting your number…"}</p>
          </div>
          {order.phone_e164 ? (
            <CopyText value={order.phone_e164} variant="primary">
              Copy number
            </CopyText>
          ) : null}
        </div>

        <div className={s.status} role="status" aria-live="polite">
          <span className={s.spin} aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/spin.svg" width={12.5} height={12.5} alt="" />
          </span>
          <div className={s.statusText}>
            <p className="t-h3">Listening for an SMS</p>
            <p className="t-small c-secondary">Most {app} codes arrive within 30 seconds.</p>
          </div>
          <div className={s.countdown}>
            <span className={s.countdownValue} aria-hidden="true">{mmss(left)}</span>
            <span className="t-small c-secondary">left before refund</span>
            <span className="sr-only">{Math.ceil(left / 60000)} minutes left before you’re refunded</span>
          </div>
        </div>

        <div className={s.bar} role="progressbar" aria-label="Time used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(elapsed * 100)}>
          <div className={s.barFill} style={{ transform: `scaleX(${elapsed})` }} />
        </div>

        {cancelState.error || swapState.error ? <Notice tone="danger">{cancelState.error ?? swapState.error}</Notice> : null}
        {swapState.message ? <Notice tone="success">{swapState.message}</Notice> : null}

        <div className="row-3">
          <form action={cancel}>
            <input type="hidden" name="order_id" value={order.id} />
            <Button type="submit" variant="secondary" loading={cancelling} disabled={swapping}>
              Cancel and refund {formatNaira(order.price_kobo)}
            </Button>
          </form>
          <form action={swap}>
            <input type="hidden" name="order_id" value={order.id} />
            <Button type="submit" variant="ghost" loading={swapping} disabled={cancelling}>
              Try a different number
            </Button>
          </form>
        </div>
        <p className="t-small c-secondary">
          If {app} says the number is already in use, try a different number. Switching is free while you’re waiting.
        </p>
      </section>

      <section className="card stack-4" aria-labelledby="what-now">
        <h2 id="what-now" className="t-h3">What to do now</h2>
        <ol className={s.steps}>
          {[
            ["Copy the number", "Use the button next to it."],
            [`Paste it into ${app}`, `Choose ${country} as the country.`],
            ["Ask for an SMS code", "Not a voice call."],
            ["Wait here", "The code shows up on this page."],
          ].map(([title, note], i) => (
            <li key={title} aria-current={i === 3 ? "step" : undefined}>
              <span className={`${s.stepNo} ${i === 3 ? s.stepNow : ""}`} aria-hidden="true">{i + 1}</span>
              <span className="stack-1" style={{ gap: 0 }}>
                <span className="t-semibold">{title}</span>
                <span className="t-small c-secondary">{note}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Received({ order, app, monthlyFromKobo }: Props & { order: OtpOrder }) {
  const [reportState, report, reporting] = useActionState<ActionState, FormData>(reportOtpAction, {});
  const [reportOpen, setReportOpen] = useState(false);
  const secs = order.received_at ? Math.round((new Date(order.received_at).getTime() - new Date(order.created_at).getTime()) / 1000) : null;
  // Fixed at mount; the server enforces the 20-minute window either way.
  const [canReport] = useState(() => Boolean(order.received_at && Date.now() - new Date(order.received_at).getTime() < 20 * 60_000 && !order.reported_at));
  const code = order.code ?? "";

  return (
    <div className="split">
      <section className="card card--panel stack-5 reveal" aria-labelledby="code-label">
        {order.received_at ? (
          <p className={s.received}>
            <Icon name="check" scale={1.25} />
            Received at {formatTime(order.received_at)}
            {secs !== null ? `, ${secs < 120 ? `${secs} seconds` : `${Math.round(secs / 60)} minutes`} after you asked` : ""}
          </p>
        ) : null}
        <p id="code-label" className="sr-only">Your code</p>
        {code ? (
          <p className={s.code} aria-describedby="code-label">{spaceCode(code)}</p>
        ) : (
          <p className="t-h3">We couldn’t find a code in the message. Read it below.</p>
        )}
        <p className="c-secondary">Full message: “{order.full_message}”</p>
        <div className="row-3">
          {code ? <CopyText value={code} variant="primary">Copy code</CopyText> : null}
          <ButtonLink href="/quick-otp">Get another OTP</ButtonLink>
        </div>
        {monthlyFromKobo ? (
          <div className={s.keep}>
            <div className={s.keepText}>
              <p className="t-semibold">Need {app} codes on the same number again?</p>
              <p className="t-small c-secondary">
                Quick OTP numbers can’t be kept. A monthly number from {formatNaira(monthlyFromKobo)} receives {app} codes any time.
              </p>
            </div>
            <ButtonLink href={`/buy?country=${order.country}`}>Get a monthly number</ButtonLink>
          </div>
        ) : null}
      </section>

      <div className="stack-5">
        <Details order={order} app={app} />
        <section className="card stack-4" aria-labelledby="didnt-work">
          <h2 id="didnt-work" className="t-h3">Code didn’t work?</h2>
          {order.reported_at || reportState.ok ? (
            <Notice tone="success">{reportState.message ?? "Thanks. We’re checking the message log and will email you."}</Notice>
          ) : canReport ? (
            <>
              <p className="c-secondary">Report it within 20 minutes. We check the message log and refund you if the code was faulty.</p>
              {reportOpen ? (
                <form action={report} className="stack-3">
                  <input type="hidden" name="order_id" value={order.id} />
                  <label htmlFor="note" className={ui.label}>What happened?</label>
                  <textarea id="note" name="note" className={s.textarea} aria-invalid={reportState.fieldErrors?.note ? true : undefined} aria-describedby={reportState.fieldErrors?.note ? "note-error" : undefined} />
                  {reportState.fieldErrors?.note ? <p id="note-error" className="t-small c-danger">{reportState.fieldErrors.note}</p> : null}
                  {reportState.error ? <Notice tone="danger">{reportState.error}</Notice> : null}
                  <SubmitButton variant="secondary" pending={reporting}>Send report</SubmitButton>
                </form>
              ) : (
                <Button variant="ghost" onClick={() => setReportOpen(true)}>Report a problem</Button>
              )}
            </>
          ) : (
            <p className="c-secondary">
              Reports close 20 minutes after the code arrives. Email <a className="link-inline" href="mailto:support@numbunner.online">support@numbunner.online</a> if you still need help.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function Details({ order, app }: { order: OtpOrder; app: string }) {
  return (
    <section className="card stack-4" aria-labelledby="otp-details">
      <h2 id="otp-details" className="t-h3">Details</h2>
      <dl className="kv">
        <div><dt>Number</dt><dd className="t-mono" style={{ fontWeight: 400 }}>{order.phone_e164 ? formatPhone(order.phone_e164) : "—"}</dd></div>
        <div><dt>App</dt><dd>{app}</dd></div>
        <div><dt>Charged</dt><dd>{formatNaira(order.price_kobo)} from wallet</dd></div>
        <div><dt>Number expires</dt><dd>{formatTime(order.expires_at)}</dd></div>
      </dl>
      {order.status === "received" ? (
        <p className="t-small c-secondary">If {app} sends a second code before then, it shows up here at no extra cost.</p>
      ) : null}
    </section>
  );
}

function Refunded({ order, app }: Props & { order: OtpOrder }) {
  return (
    <div className="split">
      <section className="card card--panel stack-5 reveal" aria-labelledby="refunded">
        <Notice tone="success">
          {formatNaira(order.price_kobo)} is back in your wallet.
        </Notice>
        <div className="stack-2">
          <h2 id="refunded" className="t-h3">No {app} code arrived, so we refunded you</h2>
          <p className="c-secondary">
            This happens when an app is slow or blocks a number. Trying another country usually works. Countries with more numbers ready deliver faster.
          </p>
        </div>
        <div className="row-3">
          <ButtonLink href={`/quick-otp?app=${order.service}`} variant="primary">Try again</ButtonLink>
          <Link href="/wallet" className="link">See your wallet</Link>
        </div>
      </section>
      <Details order={order} app={app} />
    </div>
  );
}
