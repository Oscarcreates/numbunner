import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { myOtpOrder } from "@/lib/queries";
import { syncOtp } from "@/lib/otp-service";

/** Browser poll target. Reads through RLS, then lets the server sync with the provider (throttled to 5s). */
export async function GET(_req: Request, ctx: RouteContext<"/api/otp/[id]">) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const order = await myOtpOrder(id);
  if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const fresh = order.status === "waiting" ? await syncOtp(order) : order;
  return NextResponse.json(fresh, { headers: { "Cache-Control": "no-store" } });
}
