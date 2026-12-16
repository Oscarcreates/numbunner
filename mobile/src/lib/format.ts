import { API_URL } from "./config";

/** Money is integer kobo everywhere. */
export function naira(kobo: number) {
  const n = Math.round(kobo) / 100;
  return `₦${n.toLocaleString("en-NG", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** +14155550123 → +1 415 555 0123 (light grouping that reads aloud well). */
export function phone(e164: string | null | undefined) {
  if (!e164) return "";
  const d = e164.replace(/\D/g, "");
  if (d.startsWith("1") && d.length === 11) return `+1 ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  return `+${d.slice(0, d.length - 9)} ${d.slice(-9, -6)} ${d.slice(-6, -3)} ${d.slice(-3)}`;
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
