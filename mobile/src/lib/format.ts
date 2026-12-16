import { API_URL } from "./config";

/** Money is integer kobo everywhere. */
export function naira(kobo: number) {
  const n = Math.round(kobo) / 100;
  return `₦${n.toLocaleString("en-NG", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** Same rules as the website: +1 415 555 0123, +44 7700 900123, +234 803 555 0192; other countries as dialled. */
export function phone(e164: string | null | undefined) {
  if (!e164) return "";
  const d = e164.replace(/\D/g, "");
  if (d.startsWith("1") && d.length === 11) return `+1 ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  if (d.startsWith("44") && d.length === 12) return `+44 ${d.slice(2, 6)} ${d.slice(6)}`;
  if (d.startsWith("234") && d.length === 13) return `+234 ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}`;
  return `+${d}`;
}

const names = new Intl.DisplayNames(["en"], { type: "region" });
export const countryName = (iso: string) => {
  try {
    return names.of(iso.toUpperCase()) ?? iso;
  } catch {
    return iso;
  }
};


/** The website's own SVG flags and app logos, so both apps show the same artwork. */
export const flagUrl = (iso: string) => `${API_URL}/flags/${iso.toUpperCase()}.svg`;
export const logoUrl = (slug: string) => `${API_URL}/logos/${slug}.svg`;

/** 482913 → "482 913": easier to read across to another app. */
export function spaceCode(code: string) {
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`;
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`;
  return code;
}

/** 04:59 */
export function mmss(ms: number) {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function ago(iso: string, now = Date.now()) {
  const m = Math.round((now - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
