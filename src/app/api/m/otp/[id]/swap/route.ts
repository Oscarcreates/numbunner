import { z } from "zod";
import { mobileUser, mJson, mError } from "@/lib/mobile";
import { allow } from "@/lib/ratelimit";
import { swapOtp } from "@/lib/otp-service";

/** Release the number and get another one for the same order, at no extra charge. */
export async function POST(req: Request, ctx: RouteContext<"/api/m/otp/[id]/swap">) {
  const u = await mobileUser(req);
  if (u instanceof Response) return u;
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success) return mError(404, "Order not found.");
  if (!(await allow(`otp:swap:${u.id}`, 5, 60))) return mError(429, "Wait a moment before switching again.");
  const r = await swapOtp(u.id, id.data);
  if (!r.ok) return mError(409, r.error);
  return mJson({ ok: true });
}
