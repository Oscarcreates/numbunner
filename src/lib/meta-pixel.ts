/**
 * Meta (Facebook) Pixel helpers, safe to import from client components.
 * Pixel: "Numbunner Website". Override with NEXT_PUBLIC_META_PIXEL_ID if it ever changes.
 */
export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "2982008018822325";

/** Cookie a server action sets so the browser fires an event on the next page (e.g. after sign-up). */
export const PIXEL_COOKIE = "nb_px";

type Fbq = (...args: unknown[]) => void;
declare global {
  interface Window {
    fbq?: Fbq;
  }
}

/**
 * Send a standard event. The base code loads after hydration, so if `fbq` isn't
 * there yet we retry for a few seconds instead of dropping the event.
 * Never pass phone numbers, codes or message text in `params`.
 */
export function trackPixel(event: string, params: Record<string, unknown> = {}, eventId?: string, tries = 0) {
  if (typeof window === "undefined") return;
  if (!window.fbq) {
    if (tries < 20) window.setTimeout(() => trackPixel(event, params, eventId, tries + 1), 250);
    return;
  }
  if (eventId) window.fbq("track", event, params, { eventID: eventId });
  else window.fbq("track", event, params);
}

/** Kobo → naira for the `value` parameter. */
export const nairaValue = (kobo: number) => Math.round(kobo) / 100;

/** Send any event a server action queued in the nb_px cookie, then clear it. */
export function flushPixelCookie() {
  if (typeof document === "undefined") return;
  const queued = document.cookie.split("; ").find((c) => c.startsWith(`${PIXEL_COOKIE}=`))?.split("=")[1];
  if (!queued) return;
  document.cookie = `${PIXEL_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
  if (queued.startsWith("signup")) trackPixel("CompleteRegistration", { content_name: "Account", status: true }, queued);
}
