import { mobileUser, mJson, mError } from "@/lib/mobile";
import { getOtpCountries } from "@/lib/catalog-data";
import { countryName } from "@/lib/catalog";

/** Countries one app is sold in, with price and stock, plus the wallet balance for the buy step. */
export async function GET(req: Request) {
  const u = await mobileUser(req);
  if (u instanceof Response) return u;
  const service = new URL(req.url).searchParams.get("service") ?? "";
  if (!/^[a-z0-9_-]{1,40}$/.test(service)) return mError(400, "Choose an app.");
  const [countries, wallet] = await Promise.all([getOtpCountries(service), u.db.from("wallets").select("balance_kobo").maybeSingle()]);
  return mJson({
    countries: countries.map((c) => ({ ...c, name: countryName(c.country) })),
    balance_kobo: Number(wallet.data?.balance_kobo ?? 0),
  });
}
