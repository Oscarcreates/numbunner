/** Display data for apps and countries. Prices and stock come from the database. */

export const SERVICES: Record<string, { name: string; initial: string }> = {
  whatsapp: { name: "WhatsApp", initial: "W" },
  telegram: { name: "Telegram", initial: "T" },
  google: { name: "Google", initial: "G" },
  facebook: { name: "Facebook", initial: "F" },
  instagram: { name: "Instagram", initial: "I" },
  tiktok: { name: "TikTok", initial: "TT" },
  paypal: { name: "PayPal", initial: "P" },
  x: { name: "X", initial: "X" },
  amazon: { name: "Amazon", initial: "A" },
  other: { name: "Any other app", initial: "+" },
};

export function serviceName(slug: string) {
  return SERVICES[slug]?.name ?? slug.charAt(0).toUpperCase() + slug.slice(1);
}
export function serviceInitial(slug: string) {
  return SERVICES[slug]?.initial ?? slug.charAt(0).toUpperCase();
}

export const COUNTRIES: Record<string, string> = {
  US: "United States",
  GB: "United Kingdom",
  CA: "Canada",
  DE: "Germany",
  NL: "Netherlands",
  FR: "France",
  ID: "Indonesia",
  NG: "Nigeria",
};

/**
 * Countries where Telnyx monthly numbers can’t receive SMS, so we don’t sell them.
 * Quick OTP (5sim) still works there: it uses different numbers.
 */
export const NO_MONTHLY_SMS: Record<string, string> = {
  GB: "UK monthly numbers can’t receive SMS, so they can’t be sold.",
  DE: "German monthly numbers can’t receive SMS, so they can’t be sold.",
};

const SHORT_NAMES: Record<string, string> = { US: "the US", GB: "the UK", NL: "the Netherlands" };

/** “the US, Canada and 3 other countries”, from the countries actually on sale. */
export function countryListPhrase(isos: string[], named = 3) {
  const names = isos.slice(0, named).map((c) => SHORT_NAMES[c] ?? countryName(c));
  const rest = isos.length - names.length;
  if (rest > 0) return `${names.join(", ")} and ${rest} other ${rest === 1 ? "country" : "countries"}`;
  if (names.length < 2) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function countryName(iso: string) {
  return COUNTRIES[iso] ?? iso;
}

/** Guess the app a message came from, for the inbox tile ("W", "G", …). */
export function guessSender(from: string, body: string): { slug: string; name: string; initial: string } {
  const text = `${from} ${body}`.toLowerCase();
  for (const [slug, s] of Object.entries(SERVICES)) {
    if (slug !== "other" && slug !== "x" && text.includes(slug)) return { slug, ...s };
  }
  if (/\btwitter\b|\bx\.com\b/.test(text)) return { slug: "x", ...SERVICES.x };
  const name = from.startsWith("+") ? from : from || "Unknown";
  return { slug: "", name, initial: name.replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase() || "#" };
}
