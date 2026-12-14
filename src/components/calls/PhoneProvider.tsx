"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Icon } from "@/components/ui";
import { formatPhone } from "@/lib/format";
import s from "./calls.module.css";

/* Minimal shape of the @telnyx/webrtc objects we use. */
type RtcCall = {
  id: string;
  state: string;
  direction: string;
  options: { remoteCallerNumber?: string; remoteCallerName?: string };
  answer: () => Promise<void>;
  hangup: () => Promise<void>;
  /** Send a keypad tone (DTMF) on a live call. */
  dtmf?: (digit: string) => void;
};
type RtcClient = {
  on: (event: string, cb: (arg: unknown) => void) => void;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  remoteElement?: HTMLMediaElement | string;
};

export type MicState = "unknown" | "prompt" | "granted" | "denied";

type PhoneState = {
  ready: boolean;
  /** off: browser calling isn’t available for this account (no calls number, or not set up). */
  status: "off" | "connecting" | "ready" | "error";
  mic: MicState;
  /** Ask for the microphone now, so calls can connect straight away. */
  askMic: () => Promise<boolean>;
  call: RtcCall | null;
  ringingSince: number | null;
  /** Ask the server to call `to` from `numberId`. The server rings this browser first, then connects. */
  placeCall: (numberId: string, to: string) => Promise<string | null>;
};

const PhoneContext = createContext<PhoneState | null>(null);
export const usePhone = () => useContext(PhoneContext);

/**
 * Registers this browser with Telnyx (short-lived JWT from /api/telnyx/token) so
 * calls to the user's numbers can ring here. Does nothing if the user has no
 * number with "Answer in your browser" on.
 */
export function PhoneProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<PhoneState["status"]>("off");
  const [mic, setMic] = useState<MicState>("unknown");
  const [call, setCall] = useState<RtcCall | null>(null);
  const [ringingSince, setRingingSince] = useState<number | null>(null);
  const expectOutbound = useRef(false);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    let client: RtcClient | null = null;
    let cancelled = false;
    let refresh: ReturnType<typeof setTimeout> | undefined;

    async function start() {
      const res = await fetch("/api/telnyx/token", { method: "POST" }).catch(() => null);
      if (cancelled) return;
      if (!res || (res.status !== 200 && res.status !== 204)) {
        setStatus("error");
        return;
      }
      if (res.status === 204) return; // no calls number, or browser calling not set up
      const token = await res.text();
      setStatus("connecting");
      const { TelnyxRTC } = await import("@telnyx/webrtc");
      client = new TelnyxRTC({ login_token: token }) as unknown as RtcClient;
      if (audio.current) client.remoteElement = audio.current;
      client.on("telnyx.ready", () => setStatus("ready"));
      client.on("telnyx.error", () => setStatus("error"));
      client.on("telnyx.notification", (n) => {
        const note = n as { type: string; call?: RtcCall };
        if (note.type !== "callUpdate" || !note.call) return;
        const c = note.call;
        if (c.state === "ringing") {
          // Outgoing calls we started ring back here first: answer them straight away.
          if (expectOutbound.current) {
            expectOutbound.current = false;
            c.answer().catch(() => undefined);
          } else setRingingSince(Date.now());
        }
        if (c.state === "hangup" || c.state === "destroy") {
          setCall(null);
          setRingingSince(null);
        } else setCall({ ...c, answer: () => c.answer(), hangup: () => c.hangup(), dtmf: (d: string) => c.dtmf?.(d) } as RtcCall);
      });
      await client.connect();
      // Tokens are short-lived: reconnect with a fresh one every 20 minutes.
      refresh = setTimeout(() => {
        client?.disconnect().catch(() => undefined);
        if (!cancelled) start();
      }, 20 * 60_000);
    }
    start();
    return () => {
      cancelled = true;
      clearTimeout(refresh);
      client?.disconnect().catch(() => undefined);
    };
  }, []);

  // Read the microphone permission without prompting, and follow changes.
  useEffect(() => {
    let perm: PermissionStatus | null = null;
    const update = () => perm && setMic(perm.state as MicState);
    navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((p) => {
        perm = p;
        update();
        p.addEventListener("change", update);
      })
      .catch(() => undefined);
    return () => perm?.removeEventListener("change", update);
  }, []);

  const askMic = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMic("granted");
      return true;
    } catch {
      setMic("denied");
      return false;
    }
  }, []);

  const placeCall = useCallback(async (numberId: string, to: string) => {
    expectOutbound.current = true;
    const res = await fetch("/api/calls/outbound", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ numberId, to }),
    });
    if (res.ok) return null;
    expectOutbound.current = false;
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return body.error ?? "The call didn’t go through. Try again.";
  }, []);

  return (
    <PhoneContext value={{ ready: status === "ready", status, mic, askMic, call, ringingSince, placeCall }}>
      <audio ref={audio} autoPlay hidden />
      {children}
    </PhoneContext>
  );
}

/** The dark "Incoming call from…" panel. Rendered at the top of app pages while a call rings or is live. */
export function IncomingCall() {
  const phone = usePhone();
  const [now, setNow] = useState(0);
  const ringing = phone?.call?.state === "ringing";
  useEffect(() => {
    if (!ringing) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ringing]);

  const c = phone?.call;
  if (!c || (c.state !== "ringing" && c.state !== "active")) return null;
  const who = formatPhone(c.options.remoteCallerNumber ?? "") || "Unknown caller";

  if (c.state === "active") {
    return (
      <div className={`${s.incoming} reveal`} role="status">
        <span className={s.incomingIcon} aria-hidden="true">
          <Icon name="phone" />
        </span>
        <div className={s.incomingText}>
          <span className="t-small">On a call with</span>
          <span className="t-mono-l">{who}</span>
        </div>
        <Button variant="secondary" onClick={() => c.hangup()}>
          Hang up
        </Button>
      </div>
    );
  }

  const secs = phone.ringingSince && now ? Math.max(0, Math.floor((now - phone.ringingSince) / 1000)) : 0;
  return (
    <div className={`${s.incoming} reveal`} role="alert" aria-label="Incoming call">
      <span className={s.incomingIcon} aria-hidden="true">
        <Icon name="phone" />
      </span>
      <div className={s.incomingText}>
        <span className="t-small">Incoming call from</span>
        <span className="t-mono-l">{who}</span>
        <span className="t-small" style={{ color: "var(--text-inverse-muted)" }}>
          Ringing for {secs} second{secs === 1 ? "" : "s"}.
        </span>
      </div>
      <div className="row-3">
        <Button variant="secondary" onClick={() => c.hangup()}>
          Decline
        </Button>
        <Button variant="primary" onClick={() => c.answer()}>
          Answer in browser
        </Button>
      </div>
    </div>
  );
}
