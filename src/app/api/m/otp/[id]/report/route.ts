import { z } from "zod";
import { mobileUser, mJson, mError, bodyOf } from "@/lib/mobile";
import { allow } from "@/lib/ratelimit";
import { reportOtp } from "@/lib/otp-service";

const Body = z.object({ note: z.string().trim().min(5).max(500) });

/** “The code didn’t work”: flags the order for a person to check, within 20 minutes of the code arriving. */
export async function POST(req: Request, ctx: RouteContext<"/api/m/otp/[id]/report">) {
  const u = await mobileUser(req);
  if (u instanceof Response) return u;
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success) return mError(404, "Order not found.");
  const parsed = Body.safeParse(await bodyOf(req));
  if (!parsed.success) return mError(400, "Tell us what happened first.", { note: "Tell us briefly what happened, e.g. “the app said the code was wrong”." });
  if (!(await allow(`otp:report:${u.id}`, 5, 600))) return mError(429, "Wait a few minutes before sending another report.");
  const r = await reportOtp(u.id, id.data, parsed.data.note);
  if (!r.ok) return mError(409, r.error);
  return mJson({ ok: true, message: "Thanks. We’ll check the message log and email you within one working day." });
}
