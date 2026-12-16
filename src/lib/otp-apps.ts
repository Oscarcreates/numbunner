import { SERVICES, serviceName } from "@/lib/catalog";
import type { OtpApp } from "@/lib/catalog-data";

/** One app in the Quick OTP picker. Shared by the website and the phone app so both list apps the same way. */
export type OtpAppOption = { slug: string; name: string; also: string; from: number; countries: number };

// Shown first, in this order; the rest follow by how many numbers are in stock.
const POPULAR = Object.keys(SERVICES).filter((k) => k !== "other");

export function appOptions(apps: OtpApp[]): OtpAppOption[] {
  const rank = (slug: string) => {
    if (slug === "other") return 1e9;
    const i = POPULAR.indexOf(slug);
    return i === -1 ? 1e6 : i;
  };
  return apps
    .filter((a) => a.from_kobo > 0)
    .map((a, i) => ({ a, i }))
    .sort((x, y) => rank(x.a.slug) - rank(y.a.slug) || x.i - y.i)
    .map(({ a }) => {
      const name = serviceName(a.slug);
      // A provider’s own label (“Google / Gmail / YouTube”) is used when we have no better name, and always for search.
      const tidy = name === a.slug.charAt(0).toUpperCase() + a.slug.slice(1) && a.label ? a.label : name;
      return { slug: a.slug, name: tidy, also: (a.label ?? "").toLowerCase(), from: a.from_kobo, countries: a.countries };
    });
}
