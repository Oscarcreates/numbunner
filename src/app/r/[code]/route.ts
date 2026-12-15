import { NextResponse, type NextRequest } from "next/server";
import { REF_CODE, REF_COOKIE, REF_COOKIE_DAYS } from "@/lib/referrals";

/**
 * A referral link: remember who sent this visitor, then show sign-up.
 * The code is only checked for shape here; sign-up ignores codes that don't exist.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/r/[code]">) {
  const { code: raw } = await ctx.params;
  const code = raw.toLowerCase();
  const res = NextResponse.redirect(new URL("/sign-up", req.url));
  if (REF_CODE.test(code)) {
    res.cookies.set(REF_COOKIE, code, { path: "/", maxAge: REF_COOKIE_DAYS * 86400, sameSite: "lax", httpOnly: true, secure: req.nextUrl.protocol === "https:" });
  }
  return res;
}
