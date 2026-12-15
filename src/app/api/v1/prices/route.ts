import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/api-auth";
import { getOtpApps, getOtpPrices } from "@/lib/catalog-data";

const Query = z.object({
  service: z.string().regex(/^[a-z0-9_-]{1,40}$/).optional(),
  country: z.string().regex(/^[A-Z]{2}$/).optional(),
});

/**
 * GET /api/v1/prices                → every app with its lowest price and how many countries sell it
 * GET /api/v1/prices?service=telegram → that app’s price and stock in each country
 * GET /api/v1/prices?country=GB       → every app sold in that country
 */
export async function GET(req: Request) {
  const auth = await apiUser(req);
  if (auth instanceof NextResponse) return auth;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const q = Query.safeParse({ service: sp.service || undefined, country: sp.country?.toUpperCase() || undefined });
  if (!q.success) return NextResponse.json({ error: "Use service=<app code> and/or country=<two-letter code>." }, { status: 400 });

  if (!q.data.service && !q.data.country) {
    const apps = (await getOtpApps()).map((a) => ({ service: a.slug, from_kobo: a.from_kobo, countries: a.countries }));
    return NextResponse.json({ apps }, { headers: { "Cache-Control": "no-store" } });
  }
  const prices = (await getOtpPrices(q.data)).map((p) => ({ service: p.service, country: p.country, price_kobo: Number(p.price_kobo), in_stock: p.stock > 0 }));
  return NextResponse.json({ prices }, { headers: { "Cache-Control": "no-store" } });
}
