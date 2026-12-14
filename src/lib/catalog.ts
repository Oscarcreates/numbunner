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
