import { NextResponse } from "next/server";
import { admin } from "@/lib/supabase/admin";
import { verifyTelnyxSignature, callControl, decodeState, encodeState } from "@/lib/providers/telnyx";
import { routeInbound, finishCall, saveRecording, type State } from "@/lib/voice";
import { getSettings } from "@/lib/settings";
import { getBalance } from "@/lib/wallet";
import { logProvider } from "@/lib/log";

type VoiceEvent = {
  data: {
    event_type: string;
    occurred_at: string;
    payload: {
      call_control_id: string;
      call_session_id: string;
      call_leg_id?: string;
      client_state?: string | null;
      from?: string;
      to?: string;
      direction?: "incoming" | "outgoing";
      hangup_cause?: string;
      recording_urls?: { mp3?: string };
      recording_started_at?: string;
      recording_ended_at?: string;
      transcription_text?: string;
    };
  };
};

const NO_ANSWER = new Set(["no_answer", "timeout", "user_busy", "call_rejected", "not_found", "unspecified", "originator_cancel"]);

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyTelnyxSignature(raw, req.headers.get("telnyx-signature-ed25519"), req.headers.get("telnyx-timestamp"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  const { data } = JSON.parse(raw) as VoiceEvent;
  const p = data.payload;
  const state = decodeState<State>(p.client_state);
  await logProvider("telnyx", data.event_type, p.call_session_id, 200, { from: p.from, to: p.to, cause: p.hangup_cause, k: state?.k });
  const db = admin();

  try {
    switch (data.event_type) {
      case "call.initiated": {
        if (p.direction !== "incoming" || state) break; // legs we created ourselves
        const { data: number } = await db.from("numbers").select("id, plan, status").eq("phone_e164", p.to).maybeSingle();
        if (!number || number.status === "released" || number.plan !== "sms_calls") {
          await callControl.hangup(p.call_control_id);
          break;
        }
        const { data: call, error } = await db
          .from("calls")
          .insert({ number_id: number.id, provider_call_id: p.call_session_id, direction: "inbound", from: p.from ?? "Unknown", to: p.to ?? "", result: "ringing" })
          .select("id")
          .single();
        if (error) break; // duplicate delivery
        await routeInbound(p.call_control_id, call.id);
        break;
      }

      case "call.answered": {
        if (!state) break;
        if (state.k === "b" || state.k === "out-b") {
          await db.from("calls").update({ answered_at: data.occurred_at }).eq("id", state.callId).is("answered_at", null);
        } else if (state.k === "vm") {
          await db.from("calls").update({ answered_at: data.occurred_at }).eq("id", state.callId).is("answered_at", null);
          await callControl.speak(p.call_control_id, "The person you’re calling can’t answer right now. Leave a message after the tone.", p.client_state ?? undefined);
        } else if (state.k === "out" && state.dest) {
          // The user's browser picked up: connect it to the person they're calling, limited to what the wallet covers.
          const { data: call } = await db.from("calls").select("from, number_id").eq("id", state.callId).single();
          const { data: number } = await db.from("numbers").select("user_id").eq("id", call!.number_id).single();
          const settings = await getSettings();
          const secs = Math.min(3600, Math.floor((await getBalance(number!.user_id)) / settings.call_out_kobo_per_min) * 60);
          if (secs < 60) {
            await callControl.hangup(p.call_control_id);
            break;
          }
          await db.from("calls").update({ provider_call_id: p.call_session_id }).eq("id", state.callId);
          await callControl.transfer(p.call_control_id, state.dest, call!.from, encodeState({ k: "out-b", callId: state.callId }));
        }
        break;
      }

      case "call.speak.ended": {
        if (state?.k === "vm") await callControl.recordVoicemail(p.call_control_id, p.client_state ?? undefined);
        break;
      }

      case "call.recording.saved": {
        if (p.recording_urls?.mp3) await saveRecording(p.call_session_id, p.recording_urls.mp3, p.recording_started_at, p.recording_ended_at);
        break;
      }

      case "call.recording.transcription.saved": {
        if (p.transcription_text) await db.from("calls").update({ transcript: p.transcription_text }).eq("provider_call_id", p.call_session_id);
        break;
      }

      case "call.hangup": {
        if (state?.k === "b" && state.parent && state.stage) {
          // A browser/forward leg ended without being answered: try the next option on the caller's leg.
          const { data: call } = await db.from("calls").select("answered_at, result").eq("id", state.callId).maybeSingle();
          if (call && !call.answered_at && call.result === "ringing" && NO_ANSWER.has(p.hangup_cause ?? "unspecified")) {
            await routeInbound(state.parent, state.callId, state.stage).catch(() => undefined);
          }
          break;
        }
        if (state?.k === "out-b") break; // the browser leg's hangup closes the record
        if (state?.k === "out" || state?.k === "vm" || (!state && p.direction === "incoming")) {
          const callId = state?.callId ?? (await db.from("calls").select("id").eq("provider_call_id", p.call_session_id).maybeSingle()).data?.id;
          if (callId) await finishCall(callId, data.occurred_at);
        }
        break;
      }
    }
  } catch (e) {
    console.error("[telnyx voice]", data.event_type, e);
    // 200 anyway: Telnyx retries would replay commands on a call that has moved on.
  }
  return NextResponse.json({ ok: true });
}
