import { z } from "zod";
import { mobileUser, mJson, mError } from "@/lib/mobile";
import { cancelOtp } from "@/lib/otp-service";

/** Cancel a waiting order and refund the wallet. */
export async function POST(req: Request, ctx: RouteContext<"/api/m/otp/[id]/cancel">) {
  const u = await mobileUser(req);
  if (u instanceof Response) return u;
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success) return mError(404, "Order not found.");
  const r = await cancelOtp(u.id, id.data);
  if (!r.ok) return mError(409, r.error);
  return mJson({ ok: true });
}
