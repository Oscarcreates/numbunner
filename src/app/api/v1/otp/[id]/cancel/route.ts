import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, apiError } from "@/lib/api-auth";
import { cancelOtp } from "@/lib/otp-service";

/** Cancel a waiting order and refund the wallet. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/otp/[id]/cancel">) {
  const auth = await apiUser(req);
  if (auth instanceof NextResponse) return auth;
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success) return apiError(404, "Order not found.");
  const r = await cancelOtp(auth.userId, id.data);
  if (!r.ok) return apiError(409, r.error);
  return NextResponse.json({ id: id.data, status: "refunded" });
}
