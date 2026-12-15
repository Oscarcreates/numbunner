"use client";

import { useEffect } from "react";
import { trackPixel } from "@/lib/meta-pixel";

/**
 * Fire a Meta Pixel event once per `dedupeKey` in this browser (reloads don't
 * count twice). `dedupeKey` is also sent as the event ID, so a server-side
 * Conversions API event with the same ID is merged with it.
 * With `freshUntil`, the event only fires before that time (ISO string).
 */
export function TrackOnce({
  event,
  params,
  dedupeKey,
  freshUntil,
}: {
  event: string;
  params: Record<string, unknown>;
  dedupeKey: string;
  freshUntil?: string;
}) {
  useEffect(() => {
    if (freshUntil && Date.now() > new Date(freshUntil).getTime()) return;
    const key = `nb_px_sent:${dedupeKey}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      // Storage blocked (private mode): fire anyway; the event ID still dedupes on Meta's side.
    }
    trackPixel(event, params, dedupeKey);
  }, [event, params, dedupeKey, freshUntil]);
  return null;
}
