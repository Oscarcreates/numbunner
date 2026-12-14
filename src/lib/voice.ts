import "server-only";
import { admin } from "@/lib/supabase/admin";
import { callControl, dial, encodeState, downloadRecording } from "@/lib/providers/telnyx";
import { walletApply, getBalance } from "@/lib/wallet";
import { getSettings } from "@/lib/settings";
import { formatPhone } from "@/lib/format";
import { recordSale } from "@/lib/sales";
import type { CallRow, NumberRow } from "@/lib/types";

type VoiceCall = CallRow & { answered_at: string | null; route: "browser" | "forward" | "voicemail" | "outbound" | null };

/**
 * Call Control state machine. Each leg carries a client_state:
 *   in  – the caller's leg into one of our numbers
 *   b   – a transfer leg we created (browser or forward) for an inbound call
 *   vm  – the caller's leg once we've answered for voicemail
 *   out – the browser leg of an outgoing call; out-b – the PSTN leg it was transferred to
 */
export type State = { k: "in" | "b" | "vm" | "out" | "out-b"; callId: string; parent?: string; stage?: Stage; dest?: string };
type Stage = "browser" | "forward" | "voicemail";

const ORDER: Stage[] = ["browser", "forward", "voicemail"];

async function callContext(callId: string) {
  const db = admin();
  const { data: call } = await db.from("calls").select("*").eq("id", callId).maybeSingle<VoiceCall>();
  if (!call) return null;
  const { data: number } = await db.from("numbers").select("*").eq("id", call.number_id).maybeSingle<NumberRow>();
  if (!number) return null;
  const { data: cred } = await db.from("telnyx_credentials").select("sip_username").eq("user_id", number.user_id).maybeSingle<{ sip_username: string }>();
  return { call, number, sipUsername: cred?.sip_username as string | undefined };
}

/** Max seconds the wallet can pay for at `rateKobo` a minute (capped at an hour). */
async function affordableSeconds(userId: string, rateKobo: number) {
  const balance = await getBalance(userId);
  return Math.min(3600, Math.floor(balance / rateKobo) * 60);
}

/** Try the next way to reach the user after `after` (or from the start). */
export async function routeInbound(parentCcid: string, callId: string, after?: Stage) {
  const ctx = await callContext(callId);
  if (!ctx) return callControl.hangup(parentCcid).catch(() => undefined);
  const { number, sipUsername, call } = ctx;
  const settings = await getSettings();

  for (const stage of ORDER.slice(after ? ORDER.indexOf(after) + 1 : 0)) {
    if (stage === "browser" && number.browser_answer && sipUsername) {
      await admin().from("calls").update({ route: "browser" }).eq("id", callId);
      await callControl.transfer(parentCcid, `sip:${sipUsername}@sip.telnyx.com`, call.from, encodeState({ k: "b", callId, parent: parentCcid, stage }));
      return;
    }
    if (stage === "forward" && number.forward_to) {
      const secs = await affordableSeconds(number.user_id, settings.call_forward_kobo_per_min);
      if (secs < 60) continue; // can't pay for a minute: go to voicemail instead
      await admin().from("calls").update({ route: "forward" }).eq("id", callId);
      await callControl.transfer(parentCcid, number.forward_to, number.phone_e164, encodeState({ k: "b", callId, parent: parentCcid, stage }));
      return;
    }
    if (stage === "voicemail" && number.voicemail) {
      await admin().from("calls").update({ route: "voicemail" }).eq("id", callId);
      await callControl.answer(parentCcid, encodeState({ k: "vm", callId }));
      return;
    }
  }
  await callControl.hangup(parentCcid).catch(() => undefined);
}

/** Final bookkeeping when the caller's leg ends. Charges forwarded and outgoing minutes. */
export async function finishCall(callId: string, endedAt: string) {
  const db = admin();
  const ctx = await callContext(callId);
  if (!ctx) return;
  const { call, number } = ctx;
  if (call.result !== "ringing" && call.result !== "outgoing") return; // already finished
  const answeredAt = call.answered_at ? new Date(call.answered_at).getTime() : null;
  const duration = answeredAt ? Math.max(0, Math.round((new Date(endedAt).getTime() - answeredAt) / 1000)) : 0;
  const settings = await getSettings();

  let result: string = call.direction === "outbound" ? "outgoing" : answeredAt ? "answered" : "missed";
  if (call.route === "voicemail" && call.direction === "inbound") result = call.recording_path || answeredAt ? "voicemail" : "missed";

  let charge = 0;
  if (duration > 0 && (call.route === "forward" || call.route === "outbound")) {
    const rate = call.route === "forward" ? settings.call_forward_kobo_per_min : settings.call_out_kobo_per_min;
    charge = Math.ceil(duration / 60) * rate;
    const balance = await getBalance(number.user_id);
    charge = Math.min(charge, balance); // time limits keep this rare; never take the wallet below zero
    if (charge > 0) {
      await walletApply(
        number.user_id,
        -charge,
        "charge",
        `call:${callId}`,
        call.route === "forward" ? `Forwarded call from ${formatPhone(call.from)}, ${Math.ceil(duration / 60)} min` : `Call to ${formatPhone(call.to)}, ${Math.ceil(duration / 60)} min`,
        "Wallet",
      );
    }
  }
  if (charge > 0) {
    const minutes = Math.ceil(duration / 60);
    const costPerMin = call.route === "forward" ? settings.call_forward_cost_kobo_per_min : settings.call_out_cost_kobo_per_min;
    await recordSale({
      reference: `call:${callId}`,
      userId: number.user_id,
      kind: "call",
      description: call.route === "forward" ? `Forwarded call, ${minutes} min` : `Outgoing call, ${minutes} min`,
      revenueKobo: charge,
      costKobo: costPerMin > 0 ? costPerMin * minutes : null,
    });
  }
  await db.from("calls").update({ result, duration_s: call.route === "voicemail" ? call.duration_s || duration : duration, charged_kobo: charge }).eq("id", callId);
}

export async function startOutbound(userId: string, numberId: string, to: string) {
  const db = admin();
  const { data: number } = await db.from("numbers").select("*").eq("id", numberId).eq("user_id", userId).neq("status", "released").maybeSingle<NumberRow>();
  if (!number || number.plan !== "sms_calls") return { error: "This number can’t make calls. Choose an SMS and calls number." };
  const { data: cred } = await db.from("telnyx_credentials").select("sip_username").eq("user_id", userId).maybeSingle<{ sip_username: string }>();
  if (!cred) return { error: "Your browser isn’t set up for calls yet. Reload the page and allow microphone access." };
  const settings = await getSettings();
  const secs = await affordableSeconds(userId, settings.call_out_kobo_per_min);
  if (secs < 60) return { error: "Your wallet needs enough for at least one minute. Top up and try again." };

  const { data: call, error } = await db
    .from("calls")
    .insert({ number_id: number.id, direction: "outbound", from: number.phone_e164, to, result: "outgoing", route: "outbound" })
    .select("id")
    .single();
  if (error) return { error: "We couldn’t start the call. Try again." };
  try {
    // Ring the user's browser first; when it answers we transfer that leg to the person being called.
    await dial(`sip:${cred.sip_username}@sip.telnyx.com`, number.phone_e164, encodeState({ k: "out", callId: call.id, dest: to }));
  } catch {
    await db.from("calls").delete().eq("id", call.id);
    return { error: "The call didn’t go through. Try again." };
  }
  return { ok: true as const, callId: call.id as string };
}

/** Store a voicemail recording (Telnyx URLs expire after 10 minutes). */
export async function saveRecording(sessionId: string, url: string, startedAt?: string, endedAt?: string) {
  const db = admin();
  const { data: call } = await db.from("calls").select("id, number_id").eq("provider_call_id", sessionId).maybeSingle<{ id: string; number_id: string }>();
  if (!call) return;
  const { data: number } = await db.from("numbers").select("user_id").eq("id", call.number_id).single<{ user_id: string }>();
  const bytes = await downloadRecording(url);
  const path = `${number!.user_id}/${call.id}.mp3`;
  await db.storage.from("recordings").upload(path, bytes, { contentType: "audio/mpeg", upsert: true });
  const secs = startedAt && endedAt ? Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000) : 0;
  await db.from("calls").update({ recording_path: path, result: "voicemail", duration_s: secs }).eq("id", call.id);
}
