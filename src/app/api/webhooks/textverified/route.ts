import { NextResponse } from "next/server";
import { admin } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { verifyTextVerifiedSignature } from "@/lib/providers/textverified";
import { markReceived } from "@/lib/otp-service";
import { logProvider } from "@/lib/log";

type Envelope = { event: string; id: string; data: { smsContent?: string | null; parsedCode?: string | null; reservationId?: string } };

/** Optional speed-up: polling already covers TextVerified; this just delivers codes sooner. */
export async function POST(req: Request) {
  const secret = env().TEXTVERIFIED_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "not configured" }, { status: 404 });
  const raw = await req.text();
  if (!verifyTextVerifiedSignature(raw, req.headers.get("x-webhook-signature"), secret)) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  const e = JSON.parse(raw) as Envelope;
  await logProvider("textverified", `webhook:${e.event}`, e.data?.reservationId ?? null, 200, { id: e.id, parsedCode: e.data?.parsedCode });
  if (e.event === "v2.sms.received" && e.data?.reservationId && (e.data.smsContent || e.data.parsedCode)) {
    const { data: order } = await admin()
      .from("otp_orders")
      .select("id")
      .eq("provider", "textverified")
      .eq("provider_order_id", e.data.reservationId)
      .maybeSingle<{ id: string }>();
    if (order) await markReceived(order.id, e.data.smsContent ?? e.data.parsedCode ?? "", e.data.parsedCode ?? null); // no-op unless still waiting
  }
  return NextResponse.json({ ok: true });
}
