import { NextResponse, type NextRequest } from "next/server";
import { getOtpCountries } from "@/lib/catalog-data";

/** Countries one Quick OTP app is sold in. Public catalogue data (the same rows anyone can read). */
export async function GET(req: NextRequest) {
  const service = req.nextUrl.searchParams.get("service") ?? "";
  if (!/^[a-z0-9_-]{1,40}$/.test(service)) return NextResponse.json({ error: "Choose an app." }, { status: 400 });
  const countries = await getOtpCountries(service);
  return NextResponse.json({ countries }, { headers: { "Cache-Control": "private, max-age=60" } });
}
