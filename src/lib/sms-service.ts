import "server-only";
import crypto from "node:crypto";
import { admin } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { walletApply, InsufficientFundsError } from "@/lib/wallet";
import { allow } from "@/lib/ratelimit";
import { logProvider } from "@/lib/log";
import { formatNaira } from "@/lib/money";
import { formatPhone } from "@/lib/format";
import { sendSms } from "@/lib/providers/telnyx";
import { ProviderError } from "@/lib/providers/http";
import { SMS_MAX_PARTS, canSendFrom, canadianNumber, smsDestination, smsParts, usAllowed } from "@/lib/sms";

export type SendResult = { ok: true; id: string; priceKobo: number; balanceKobo: number } | { ok: false; error: string; field?: "to" | "text" };

const refundRef = (id: string) => `sms-refund:${id}`;

/** Why a send failed, in words a customer can act on. Telnyx error codes come from its send-message docs. */
function failureReason(e: unknown) {
  const errs = e instanceof ProviderError ? ((e.body as { errors?: { code?: string; title?: string }[] })?.errors ?? []) : [];
  const codes = errs.map((x) => String(x.code ?? ""));
  if (codes.includes("40300") || errs.some((x) => /stop/i.test(x.title ?? ""))) {
    return "This person replied STOP to your number, so texts to them are blocked. They can reply START to allow texts again.";
  }
  if (e instanceof ProviderError && e.status === 429) return "Too many texts are going out right now. Wait a minute and try again.";
  return "We couldn’t send this text. Try again in a few minutes.";
}

/**
 * Charge, record and send one text. Money first (idempotent on the message id), then Telnyx;
 * if Telnyx refuses, the charge is refunded straight away. Delivery updates arrive on the messaging webhook.
 */
export async function sendText(userId: string, numberId: string, toInput: string, textInput: string): Promise<SendResult> {
  const db = admin();
  const text = textInput.replace(/\r\n/g, "\n").trim();
  const settings = await getSettings();
  const isAdmin = settings.sms_us_destinations === 1 ? !!(await db.from("admins").select("user_id").eq("user_id", userId).maybeSingle()).data : false;
  const us = usAllowed(settings.sms_us_destinations, isAdmin);
  const to = smsDestination(toInput, us);
  if (!to) {
    return {
      ok: false,
      field: "to",
      error: us
        ? "Enter a Canadian or US mobile number, like 416 555 0142."
        : "Enter a Canadian mobile number, like 416 555 0142. Texts go to Canada only for now.",
    };
  }
  if (!text) return { ok: false, field: "text", error: "Write your message." };
  const { parts } = smsParts(text);
  if (parts > SMS_MAX_PARTS) return { ok: false, field: "text", error: `That’s ${parts} texts long. Keep it to ${SMS_MAX_PARTS}.` };

  const { data: number } = await db.from("numbers").select("id, user_id, phone_e164, country, status").eq("id", numberId).maybeSingle();
  if (!number || number.user_id !== userId) return { ok: false, error: "We couldn’t find that number." };
  if (!canSendFrom(number.country)) return { ok: false, error: "Sending texts works on Canadian numbers only for now." };
  if (number.status !== "active") return { ok: false, error: "Renew this number to send texts from it." };
  if (to === number.phone_e164) return { ok: false, field: "to", error: "That’s this number. Enter the number you want to text." };

  if (!(await allow(`sms:send:${userId}`, 10, 60))) return { ok: false, error: "You’ve sent 10 texts in a minute. Wait a minute, then send the next one." };
  if (!(await allow(`sms:day:${userId}`, 100, 86400))) return { ok: false, error: "You’ve reached 100 texts today. You can send more tomorrow." };
  if (!(await allow("sms:send:all", 600, 3600))) return { ok: false, error: "Too many texts are going out right now. Try again in a few minutes." };

  const priceKobo = parts * settings.sms_out_kobo_per_part;
  const id = crypto.randomUUID();

  let balanceKobo: number;
  try {
    ({ balanceKobo } = await walletApply(userId, -priceKobo, "charge", `sms:${id}`, `Text to ${formatPhone(to)} from ${formatPhone(number.phone_e164)}`));
  } catch (e) {
    if (e instanceof InsufficientFundsError) return { ok: false, error: `This text costs ${formatNaira(priceKobo)}. Top up your wallet to send it.` };
    throw e;
  }

  const now = new Date().toISOString();
  const { error: insertError } = await db.from("messages").insert({
    id,
    number_id: number.id,
    user_id: userId,
    direction: "outbound",
    from: number.phone_e164,
    to,
    body: text,
    status: "sending",
    parts,
    price_kobo: priceKobo,
    received_at: now,
  });
  if (insertError) {
    await walletApply(userId, priceKobo, "refund", refundRef(id), `Refund: text to ${formatPhone(to)} wasn’t sent`);
    return { ok: false, error: "Sending texts isn’t ready yet. Your money is back in your wallet." };
  }

  try {
    const sent = await sendSms(number.phone_e164, to, text, `sms-${id}`);
    const status = sent.to?.[0]?.status === "sent" ? "sent" : "sending";
    await db.from("messages").update({ provider_message_id: sent.id, status }).eq("id", id).eq("status", "sending");
    await logProvider("telnyx", "sms-send", id, 200, { message: sent.id, from: number.phone_e164, to, us: !canadianNumber(to), parts: sent.parts ?? parts, status: sent.to?.[0]?.status, cost: sent.cost ?? null });
    return { ok: true, id, priceKobo, balanceKobo };
  } catch (e) {
    const reason = failureReason(e);
    await db.from("messages").update({ status: "failed", error: reason }).eq("id", id);
    await walletApply(userId, priceKobo, "refund", refundRef(id), `Refund: text to ${formatPhone(to)} wasn’t sent`);
    return { ok: false, error: `${reason} We’ve refunded ${formatNaira(priceKobo)} to your wallet.` };
  }
}

type Status = "sending" | "sent" | "delivered" | "failed";
const FINAL: Status[] = ["delivered", "failed"];

/** message.sent / message.finalized from Telnyx → update the row; a failed delivery refunds the text. */
export async function outboundStatus(payload: {
  id: string;
  to?: { status?: string }[];
  errors?: { code?: string; title?: string; detail?: string }[];
  cost?: { amount?: string | number | null; currency?: string } | null;
}) {
  const db = admin();
  let row: { id: string; user_id: string | null; to: string | null; status: Status; price_kobo: number | null } | null = null;
  for (let attempt = 0; attempt < 2 && !row; attempt++) {
    // The webhook can beat our own update with the Telnyx id by a moment.
    if (attempt) await new Promise((r) => setTimeout(r, 1500));
    const { data } = await db.from("messages").select("id, user_id, to, status, price_kobo").eq("provider_message_id", payload.id).eq("direction", "outbound").maybeSingle();
    row = data;
  }
  await logProvider("telnyx", "sms-status", payload.id, 200, { to_status: payload.to?.[0]?.status, errors: payload.errors ?? [], cost: payload.cost ?? null, found: !!row });
  if (!row || FINAL.includes(row.status)) return;

  const raw = payload.to?.[0]?.status ?? "";
  const next: Status | null =
    raw === "delivered" ? "delivered"
    : ["delivery_failed", "sending_failed", "expired"].includes(raw) ? "failed"
    : ["sent", "delivery_unconfirmed"].includes(raw) ? "sent"
    : null;
  if (!next || next === row.status) return;

  const error = next === "failed" ? "The text didn’t reach this number. We’ve refunded it to your wallet." : null;
  await db.from("messages").update({ status: next, error }).eq("id", row.id).not("status", "in", "(delivered,failed)");
  if (next === "failed" && row.user_id && row.price_kobo) {
    await walletApply(row.user_id, row.price_kobo, "refund", refundRef(row.id), `Refund: text to ${row.to ? formatPhone(row.to) : "a number"} wasn’t delivered`);
  }
}
