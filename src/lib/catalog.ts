/** Display data for apps and countries. Prices and stock come from the database. */
import { LOGO_FILES } from "@/lib/logo-files";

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

/** Proper names for popular apps that have no logo file (the logo list carries the rest). */
const APP_NAMES: Record<string, string> = {
  yahoo: "Yahoo", openai: "OpenAI (ChatGPT)", linkedin: "LinkedIn", microsoft: "Microsoft", grabtaxi: "Grab",
  bigolive: "Bigo Live", magicpin: "magicpin", glowroad: "GlowRoad", craigslist: "Craigslist", redbook: "Xiaohongshu (RED)",
  jiomart: "JioMart", poshmark: "Poshmark", aol: "AOL", careem: "Careem", weibo: "Weibo", rummycircle: "RummyCircle",
  iqos: "IQOS", alibaba: "Alibaba", kwai: "Kwai", hily: "Hily", getir: "Getir", michat: "MiChat", grindr: "Grindr",
  bolt: "Bolt", noon: "noon", wolt: "Wolt", happn: "happn", didi: "DiDi", tango: "Tango", douyu: "Douyu",
  blizzard: "Blizzard (Battle.net)", olx: "OLX", lazada: "Lazada", yemeksepeti: "Yemeksepeti", trip: "Trip.com",
  huya: "Huya", tantan: "Tantan", olacabs: "Ola", meesho: "Meesho", gett: "Gett", trendyol: "Trendyol", imo: "imo",
  dominospizza: "Domino’s", hepsiburadacom: "Hepsiburada", tencentqq: "QQ", dream11: "Dream11", likee: "Likee",
  iqiyi: "iQIYI", bet365: "bet365", talabat: "talabat", foodora: "foodora", blablacar: "BlaBlaCar", zepto: "Zepto",
  jd: "JD.com", vkontakte: "VK", mailru: "Mail.ru", yandex: "Yandex", ok: "OK.ru", skout: "Skout", bumble: "Bumble",
  yalla: "Yalla", nttgame: "NTT Game", mocospace: "MocoSpace", "888casino": "888 Casino", "99acres": "99acres",
  my11circle: "My11Circle", winzo: "WinZO", zupee: "Zupee", signal: "Signal", gmail: "Gmail", hinge: "Hinge",
  coinbase: "Coinbase", binance: "Binance", bybit: "Bybit", kucoin: "KuCoin", claude: "Claude", anthropic: "Anthropic",
};

/** An app’s display name: our own list, then the logo list, then the code tidied up. */
export function serviceName(slug: string) {
  return SERVICES[slug]?.name ?? APP_NAMES[slug] ?? LOGO_FILES[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1);
}
export function serviceInitial(slug: string) {
  return SERVICES[slug]?.initial ?? serviceName(slug).replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase();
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

let displayNames: Intl.DisplayNames | null | undefined;

export function countryName(iso: string) {
  if (COUNTRIES[iso]) return COUNTRIES[iso];
  if (displayNames === undefined) {
    try {
      displayNames = new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      displayNames = null;
    }
  }
  try {
    return displayNames?.of(iso) ?? iso;
  } catch {
    return iso;
  }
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
