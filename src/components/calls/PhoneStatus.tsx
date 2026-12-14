"use client";

import { Button, Notice } from "@/components/ui";
import { usePhone } from "./PhoneProvider";

/** Whether this browser can ring and place calls right now, and what to do if not. */
export function PhoneStatus() {
  const phone = usePhone();
  if (!phone) return null;
  const { status, mic, askMic } = phone;

  if (status === "off") {
    return <Notice tone="warning">Calling from the browser isn’t available on this account yet. Incoming calls go to forwarding or voicemail.</Notice>;
  }
  if (status === "error") {
    return <Notice tone="danger">We couldn’t connect your browser for calls. Reload the page to try again.</Notice>;
  }
  if (status === "connecting") {
    return (
      <p role="status" className="t-small c-secondary">
        Connecting your browser for calls…
      </p>
    );
  }
  if (mic === "denied") {
    return <Notice tone="warning">Your microphone is blocked. Allow it for this site in your browser’s settings, then reload the page.</Notice>;
  }
  if (mic !== "granted") {
    return (
      <div className="stack-3">
        <p className="t-small c-secondary">Allow your microphone so you can talk on calls.</p>
        <div>
          <Button variant="secondary" onClick={() => askMic()}>
            Allow microphone
          </Button>
        </div>
      </div>
    );
  }
  return (
    <Notice tone="success">Ready. Calls to your number ring here while you’re signed in, and you can call out below.</Notice>
  );
}
