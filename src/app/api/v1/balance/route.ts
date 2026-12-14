import { NextResponse } from "next/server";
import { apiUser } from "@/lib/api-auth";
import { getBalance } from "@/lib/wallet";

export async function GET(req: Request) {
  const auth = await apiUser(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ balance_kobo: await getBalance(auth.userId), currency: "NGN" }, { headers: { "Cache-Control": "no-store" } });
}
