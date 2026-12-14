import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, apiError, publicOrder } from "@/lib/api-auth";
import { admin } from "@/lib/supabase/admin";
import { syncOtp } from "@/lib/otp-service";
import type { OtpOrder } from "@/lib/types";

/** Poll an order. Checks the provider at most every 5 seconds. */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/otp/[id]">) {
  const auth = await apiUser(req);
  if (auth instanceof NextResponse) return auth;
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success) return apiError(404, "Order not found.");
  const { data } = await admin().from("otp_orders").select("*").eq("id", id.data).eq("user_id", auth.userId).maybeSingle();
  if (!data) return apiError(404, "Order not found.");
  const order = data as unknown as OtpOrder;
  const fresh = order.status === "waiting" ? await syncOtp(order) : order;
  return NextResponse.json(publicOrder(fresh), { headers: { "Cache-Control": "no-store" } });
}
