import { NextResponse } from "next/server";
import { admin } from "@/lib/supabase/admin";
import { verifyTelnyxSignature } from "@/lib/providers/telnyx";
import { extractCode } from "@/lib/codes";
import { emails, emailForUser } from "@/lib/email";
import { logProvider } from "@/lib/log";
import { pushToUser } from "@/lib/push";
import { guessSender } from "@/lib/catalog";
import { formatPhone, spaceCode } from "@/lib/format";
import { outboundStatus } from "@/lib/sms-service";

type Inbound = {
  data: {
    event_type: string;
    id: string;
    payload: { id: string; text: string; from: { phone_number: string }; to: { phone_number: string }[]; received_at?: string };
  };
};

/** Inbound SMS to a monthly number → messages row → Realtime pushes it to the user's inbox. Also delivery updates for outbound texts. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyTelnyxSignature(raw, req.headers.get("telnyx-signature-ed25519"), req.headers.get("telnyx-timestamp"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  const event = JSON.parse(raw) as Inbound;
  const type = event.data?.event_type;
  if (type === "message.sent" || type === "message.finalized") {
    // Delivery updates for texts our customers send (Telnyx calls the profile webhook for these).
    await outboundStatus(event.data.payload as unknown as Parameters<typeof outboundStatus>[0]);
    return NextResponse.json({ ok: true });
  }
  if (type !== "message.received") return NextResponse.json({ ok: true });
  const p = event.data.payload;
  await logProvider("telnyx", "sms-received", p.id, 200, { from: p.from?.phone_number, to: p.to?.[0]?.phone_number });

  const to = p.to?.[0]?.phone_number;
  const db = admin();
  const { data: number } = await db.from("numbers").select("id, user_id, phone_e164").eq("phone_e164", to).neq("status", "released").maybeSingle();
  if (!number) return NextResponse.json({ ok: true, ignored: "unknown number" });

  const code = extractCode(p.text ?? "");
  const { error } = await db.from("messages").insert({
    number_id: number.id,
    provider_message_id: p.id, // unique: Telnyx retries are ignored
    from: p.from?.phone_number ?? "Unknown",
    body: p.text ?? "",
    extracted_code: code,
    received_at: p.received_at ?? new Date().toISOString(),
  });
  if (error && !error.message.includes("duplicate")) return NextResponse.json({ error: "store failed" }, { status: 500 });

  if (!error) {
    // Only for a new message: a Telnyx retry hits the unique id above and doesn't notify twice.
    const guess = guessSender(p.from?.phone_number ?? "", p.text ?? "");
    const sender = { ...guess, name: guess.name.startsWith("+") ? formatPhone(guess.name) : guess.name };
    await pushToUser(number.user_id, {
      title: code ? `${sender.name} code: ${spaceCode(code)}` : `New text from ${sender.name}`,
      body: `${p.text ?? ""}`.trim() || `To ${formatPhone(number.phone_e164)}`,
      url: `/numbers?id=${number.id}`,
    });
    const { data: prefs } = await db.from("notification_prefs").select("copy_codes").eq("user_id", number.user_id).maybeSingle();
    if (prefs?.copy_codes) {
      const email = await emailForUser(number.user_id);
      if (email) await emails.codeCopy(email, number.phone_e164, p.text ?? "");
    }
  }
  return NextResponse.json({ ok: true });
}
