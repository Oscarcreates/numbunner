/** Money is always integer kobo. These helpers only format; they never do float maths on money. */

const MINUS = "−";

export function formatNaira(kobo: number | bigint, opts: { sign?: boolean } = {}): string {
  const k = typeof kobo === "bigint" ? kobo : BigInt(Math.trunc(kobo));
  const negative = k < BigInt(0);
  const abs = negative ? -k : k;
  const naira = abs / BigInt(100);
  const rest = abs % BigInt(100);
  const whole = naira.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = rest === BigInt(0) ? `₦${whole}` : `₦${whole}.${rest.toString().padStart(2, "0")}`;
  if (negative) return `${MINUS}${body}`;
  return opts.sign ? `+${body}` : body;
}

/** "10,000" or "10000" or "₦10,000.50" → kobo. Returns null if not a valid amount. */
export function parseNairaToKobo(input: string): number | null {
  const clean = input.replace(/[₦,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [n, d = ""] = clean.split(".");
  const kobo = Number(n) * 100 + Number(d.padEnd(2, "0"));
  return Number.isSafeInteger(kobo) ? kobo : null;
}

export const NAIRA = 100; // kobo per naira

/** Apply a whole-number percentage to kobo using integer maths, rounding up to the next naira. */
export function priceFromCost(costUsdCents: number, fxNgnPerUsd: number, markupPercent: number): number {
  // cost in kobo = cents * fx (NGN per USD) since 1 USD-cent = fx kobo
  const costKobo = costUsdCents * fxNgnPerUsd;
  const withMarkup = Math.ceil((costKobo * (100 + markupPercent)) / 100);
  return Math.ceil(withMarkup / NAIRA) * NAIRA;
}
