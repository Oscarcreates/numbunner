import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { createTelephonyCredential, credentialToken } from "@/lib/providers/telnyx";
import { allow } from "@/lib/ratelimit";

/**
 * Short-lived WebRTC login token for the signed-in user's browser.
 * 204 means "no browser calling for you" (not set up, or no calls number), which the client treats as off.
 */
export async function POST() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  if (!env().TELNYX_CREDENTIAL_CONNECTION_ID) return new NextResponse(null, { status: 204 });
  if (!(await allow(`rtc-token:${user.id}`, 20, 3600))) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  const db = admin();
  const { count } = await db
    .from("numbers")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("plan", "sms_calls")
    .neq("status", "released");
  if (!count) return new NextResponse(null, { status: 204 });

  let { data: cred } = await db.from("telnyx_credentials").select("credential_id, sip_username").eq("user_id", user.id).maybeSingle<{ credential_id: string; sip_username: string }>();
  if (!cred) {
    const created = await createTelephonyCredential(user.id);
    cred = { credential_id: created.id, sip_username: created.sip_username };
    await db.from("telnyx_credentials").upsert({ user_id: user.id, ...cred });
  }
  const token = await credentialToken(cred.credential_id);
  return new NextResponse(token, { headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
}
