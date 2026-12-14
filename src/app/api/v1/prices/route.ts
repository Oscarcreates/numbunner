import { NextResponse } from "next/server";
import { apiUser } from "@/lib/api-auth";
import { getOtpPrices } from "@/lib/catalog-data";

export async function GET(req: Request) {
  const auth = await apiUser(req);
  if (auth instanceof NextResponse) return auth;
  const prices = (await getOtpPrices()).map((p) => ({ service: p.service, country: p.country, price_kobo: Number(p.price_kobo), in_stock: p.stock > 0 }));
  return NextResponse.json({ prices }, { headers: { "Cache-Control": "no-store" } });
}
