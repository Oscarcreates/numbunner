import { z } from "zod";
import { mobileUser, mJson, mError, bodyOf } from "@/lib/mobile";
import { allow } from "@/lib/ratelimit";
import { admin } from "@/lib/supabase/admin";

const Token = z.string().regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/);
const Body = z.object({ token: Token, platform: z.enum(["ios", "android"]) });

/** The app registers its Expo push token after sign-in. A device that signs in as someone else moves to them. */
export async function POST(req: Request) {
  const u = await mobileUser(req);
  if (u instanceof Response) return u;
  const parsed = Body.safeParse(await bodyOf(req));
  if (!parsed.success) return mError(400, "That isn’t a push token.");
  if (!(await allow(`push-token:${u.id}`, 20, 3600))) return mError(429, "Too many requests. Try again later.");
  const { error } = await admin()
    .from("push_tokens")
    .upsert({ token: parsed.data.token, user_id: u.id, platform: parsed.data.platform, last_seen_at: new Date().toISOString() }, { onConflict: "token" });
  if (error) {
    console.error("[push-token]", error.message);
    return mError(503, "Notifications aren’t ready yet. Try again later.");
  }
  return mJson({ ok: true });
}

/** On sign-out: this device stops getting this account's notifications. */
export async function DELETE(req: Request) {
  const u = await mobileUser(req);
  if (u instanceof Response) return u;
  const parsed = z.object({ token: Token }).safeParse(await bodyOf(req));
  if (!parsed.success) return mError(400, "That isn’t a push token.");
  await admin().from("push_tokens").delete().eq("token", parsed.data.token).eq("user_id", u.id);
  return mJson({ ok: true });
}
