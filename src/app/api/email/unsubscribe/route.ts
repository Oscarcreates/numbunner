import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { admin } from "@/lib/supabase/admin";
import { validUnsubscribe } from "@/lib/followups";
import { allow } from "@/lib/ratelimit";

const Query = z.object({ u: z.uuid(), t: z.string().regex(/^[A-Za-z0-9_-]{32}$/) });

/**
 * Turns off follow-up emails. POST only, so link scanners that open every link can't trigger it:
 * mail apps send a one-click POST (List-Unsubscribe-Post), and /unsubscribe posts here from its button.
 */
export async function POST(req: NextRequest) {
  const parsed = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  const back = new URL("/unsubscribe", req.nextUrl.origin);
  if (!parsed.success || !validUnsubscribe(parsed.data.u, parsed.data.t)) {
    back.searchParams.set("error", "1");
    return NextResponse.redirect(back, 303);
  }
  if (!(await allow(`unsubscribe:${parsed.data.u}`, 10, 3600))) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { error } = await admin().from("notification_prefs").update({ tips: false }).eq("user_id", parsed.data.u);
  back.searchParams.set(error ? "error" : "done", "1");
  return NextResponse.redirect(back, 303);
}
