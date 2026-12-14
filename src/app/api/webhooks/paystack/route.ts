import { NextResponse } from "next/server";
import { verifyPaystackSignature, type Charge } from "@/lib/providers/paystack";
import { processCharge } from "@/lib/payments";
import { logProvider } from "@/lib/log";

/** Paystack → us. The only path (besides the server-side verify on the return page) that credits a wallet. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyPaystackSignature(raw, req.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  const event = JSON.parse(raw) as { event: string; data: Charge };
  await logProvider("paystack", `webhook:${event.event}`, event.data?.reference ?? null, 200, {
    status: event.data?.status,
    amount: event.data?.amount,
    channel: event.data?.channel,
  });
  if (event.event === "charge.success") {
    try {
      await processCharge(event.data); // idempotent on the reference
    } catch (e) {
      console.error("[paystack webhook]", e);
      return NextResponse.json({ error: "retry" }, { status: 500 }); // Paystack retries
    }
  }
  return NextResponse.json({ ok: true });
}
