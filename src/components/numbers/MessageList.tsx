"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { CopyCode, Empty } from "@/components/ui";
import { guessSender } from "@/lib/catalog";
import { relativeTime } from "@/lib/format";
import type { MessageRow } from "@/lib/types";
import s from "./numbers.module.css";

/** Inbox for one number. New SMS arrive live through Supabase Realtime (RLS applies). */
export function MessageList({ numberId, initial }: { numberId: string; initial: MessageRow[] }) {
  const [messages, setMessages] = useState(initial);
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
      .subscribe();
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearInterval(tick);
      supabase.removeChannel(channel);
    };
  }, [numberId]);

  if (!messages.length) {
    return (
      <Empty title="No messages yet">
        <p className="c-secondary">Use this number to sign up for an app. Codes show up here within seconds, without refreshing.</p>
      </Empty>
    );
  }

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {fresh ? `New message from ${guessSender(messages[0].from, messages[0].body).name}` : ""}
      </p>
      <ul className={s.messages}>
        {messages.map((m) => {
          const sender = guessSender(m.from, m.body);
          return (
            <li key={m.id} className={`${s.message} ${m.id === fresh ? `${s.messageNew} reveal` : ""}`}>
              <span className="tile tile--white" aria-hidden="true">
                {sender.initial}
              </span>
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
            </li>
          );
        })}
      </ul>
    </>
  );
}
