"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { AppLogo, Button, CopyCode, Empty, Icon } from "@/components/ui";
import { guessSender } from "@/lib/catalog";
import { formatPhone, relativeTime } from "@/lib/format";
import { smsDestination } from "@/lib/sms";
import type { MessageRow } from "@/lib/types";
import { SendText } from "./SendText";
import s from "./numbers.module.css";

const STATUS: Record<string, string> = { sending: "Sending…", sent: "Sent", delivered: "Delivered", failed: "Not delivered" };

/**
 * Inbox for one number. New SMS arrive live through Supabase Realtime (RLS applies).
 * With `send` (Canadian numbers), it also has a compose box, and sent texts update as they're delivered.
 */
export function MessageList({ numberId, initial, send }: { numberId: string; initial: MessageRow[]; send?: { priceKobo: number; us?: boolean } }) {
  const [messages, setMessages] = useState(initial);
  const [to, setTo] = useState("");
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [fresh, setFresh] = useState<string | null>(() =>
    initial[0] && Date.now() - new Date(initial[0].received_at).getTime() < 60_000 ? initial[0].id : null,
  );
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`messages:${numberId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `number_id=eq.${numberId}` },
        (payload) => {
          const m = payload.new as MessageRow;
          setMessages((prev) => (prev.some((p) => p.id === m.id) ? prev : [m, ...prev]));
          setFresh(m.id);
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages", filter: `number_id=eq.${numberId}` },
        (payload) => {
          const m = payload.new as MessageRow;
          setMessages((prev) => prev.map((p) => (p.id === m.id ? { ...p, ...m } : p)));
        },
      )
      .subscribe();
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearInterval(tick);
      supabase.removeChannel(channel);
    };
  }, [numberId]);

  const compose = send ? <SendText numberId={numberId} priceKobo={send.priceKobo} us={send.us} to={to} onTo={setTo} textRef={textRef} /> : null;

  if (!messages.length) {
    return (
      <>
        {compose}
        <Empty title="No messages yet">
          <p className="c-secondary">Use this number to sign up for an app. Codes show up here within seconds, without refreshing.</p>
        </Empty>
      </>
    );
  }

  const latest = messages[0];
  return (
    <>
      {compose}
      <p className="sr-only" aria-live="polite">
        {fresh && latest.direction !== "outbound" ? `New message from ${guessSender(latest.from, latest.body).name}` : ""}
      </p>
      <ul className={s.messages}>
        {messages.map((m) => {
          if (m.direction === "outbound") {
            return (
              <li key={m.id} className={s.message}>
                <span className="tile tile--white" aria-hidden="true"><Icon name="out-arrow" /></span>
                <div className={s.messageBody}>
                  <p className="row-2">
                    <span className="t-semibold">To {m.to ? formatPhone(m.to) : "unknown"}</span>
                    <time className="t-small c-secondary" dateTime={m.received_at} suppressHydrationWarning>
                      {relativeTime(m.received_at, now)}
                    </time>
                  </p>
                  <p className={s.messageText}>{m.body}</p>
                  <p className={`t-small ${m.status === "failed" ? "c-danger" : "c-secondary"}`} aria-live="polite">
                    {m.status === "failed" ? m.error || "Not delivered. We’ve refunded it to your wallet." : STATUS[m.status ?? "sent"]}
                  </p>
                </div>
              </li>
            );
          }
          const guess = guessSender(m.from, m.body);
          const sender = { ...guess, name: guess.name.startsWith("+") ? formatPhone(guess.name) : guess.name };
          const replyTo = send ? smsDestination(m.from, !!send.us) : null;
          return (
            <li key={m.id} className={`${s.message} ${m.id === fresh ? `${s.messageNew} reveal` : ""}`}>
              <AppLogo slug={sender.slug} fallback={sender.initial} white />
              <div className={s.messageBody}>
                <p className="row-2">
                  <span className="t-semibold">{sender.name}</span>
                  <time className="t-small c-secondary" dateTime={m.received_at} suppressHydrationWarning>
                    {relativeTime(m.received_at, now)}
                  </time>
                </p>
                <p className={s.messageText}>{m.body}</p>
              </div>
              {m.extracted_code ? <CopyCode code={m.extracted_code} label={`Copy ${sender.name} code ${m.extracted_code}`} /> : null}
              {replyTo && !m.extracted_code ? (
                <Button
                  variant="secondary"
                  className={s.reply}
                  onClick={() => {
                    setTo(formatPhone(replyTo));
                    textRef.current?.focus();
                  }}
                  aria-label={`Reply to ${formatPhone(replyTo)}`}
                >
                  Reply
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
