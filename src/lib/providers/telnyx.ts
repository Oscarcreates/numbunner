import "server-only";
import crypto from "node:crypto";
import { env } from "@/lib/env";
import { call, ProviderError } from "./http";

// https://developers.telnyx.com — API v2.
const BASE = "https://api.telnyx.com/v2";
const P = "telnyx";

function headers() {
  return { Authorization: `Bearer ${env().TELNYX_API_KEY}`, "Content-Type": "application/json" };
}

async function tx<T>(action: string, path: string, init: RequestInit & { ref?: string; raw?: boolean; quiet?: boolean } = {}) {
  return call<T>(P, action, `${BASE}${path}`, { ...init, headers: { ...headers(), ...(init.headers ?? {}) } });
}

export type Available = {
  phone_number: string;
  best_effort: boolean;
  phone_number_type?: string;
  cost_information?: { monthly_cost?: string; upfront_cost?: string };
};

export async function searchNumbers(country: string, plan: "sms" | "sms_calls", limit = 6) {
  const q = new URLSearchParams();
  q.set("filter[country_code]", country);
  q.append("filter[features][]", "sms");
  if (plan === "sms_calls") q.append("filter[features][]", "voice");
  q.set("filter[limit]", String(limit));
  q.set("filter[exclude_held_numbers]", "true");
  const { data } = await tx<{ data: Available[]; meta?: { total_results?: number } }>("search-numbers", `/available_phone_numbers?${q}`);
  return { numbers: data.data.filter((n) => !n.best_effort), total: data.meta?.total_results ?? data.data.length };
}

type Coverage = Record<string, { code: string; numbers: boolean; features: string[] }>;

/** What Telnyx sells now for one plan: lowest monthly and one-off cost, and the paperwork it asks for. */
export type Offer = { monthlyUsd: number; upfrontUsd: number; docs: string[] };

/** offer null: Telnyx offers none now; undefined: the check failed. */
export type MonthlyCandidate = { country: string; name: string; sms: Offer | null | undefined; smsCalls: Offer | null | undefined };

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Telnyx rate-limits searches; back off and try again rather than report “none”. */
async function retry<T>(fn: () => Promise<T>): Promise<T | undefined> {
  for (const wait of [0, 1500, 4000]) {
    if (wait) await pause(wait);
    try {
      return await fn();
    } catch {
      // try again
    }
  }
  return undefined;
}

type Requirement = { phone_number_type: string; requirement_types?: { name: string }[] };

/**
 * Documents Telnyx needs before it will activate a number, by number type (mobile, local…).
 * GET /v2/requirements?filter[country_code]&filter[action]=ordering. Orders without them stay pending.
 */
export async function orderingRequirements(country: string): Promise<Record<string, string[]>> {
  const q = new URLSearchParams({ "filter[country_code]": country, "filter[action]": "ordering", "page[size]": "50" });
  const { data } = await tx<{ data: Requirement[] }>("requirements", `/requirements?${q}`, { quiet: true });
  const out: Record<string, string[]> = {};
  for (const r of data.data ?? []) {
    const names = (r.requirement_types ?? []).map((t) => t.name).filter(Boolean);
    if (names.length) out[r.phone_number_type] = [...new Set([...(out[r.phone_number_type] ?? []), ...names])];
  }
  return out;
}

async function offerFor(country: string, plan: "sms" | "sms_calls", reqs: Record<string, string[]>): Promise<Offer | null | undefined> {
  const q = new URLSearchParams();
  q.set("filter[country_code]", country);
  q.append("filter[features][]", "sms");
  if (plan === "sms_calls") q.append("filter[features][]", "voice");
  q.set("filter[limit]", "5");
  q.set("filter[exclude_held_numbers]", "true");
  return retry(async () => {
    let data: { data: Available[] };
    try {
      ({ data } = await tx<{ data: Available[] }>("search-numbers", `/available_phone_numbers?${q}`, { quiet: true }));
    } catch (e) {
      // 400 “No coverage found in the specified country…”: none for sale, not a failed check.
      if (e instanceof ProviderError && e.status === 400) return null;
      throw e;
    }
    const nums = data.data
      .filter((n) => !n.best_effort)
      .map((n) => ({ m: Number(n.cost_information?.monthly_cost), u: Number(n.cost_information?.upfront_cost ?? 0) || 0, type: n.phone_number_type ?? "" }))
      .filter((n) => Number.isFinite(n.m) && n.m > 0)
      .sort((a, b) => a.m + a.u - (b.m + b.u));
    const best = nums[0];
    if (!best) return null;
    return { monthlyUsd: best.m, upfrontUsd: best.u, docs: reqs[best.type] ?? [] };
  });
}

/**
 * Countries where Telnyx sells numbers that can receive SMS, with today’s costs and paperwork.
 * For the admin to decide what to sell; nothing here goes on sale by itself.
 * One search at a time, so customers’ own number searches aren’t rate-limited because of it.
 */
export async function monthlyCandidates(): Promise<MonthlyCandidate[]> {
  const { data } = await tx<{ data: Coverage }>("country-coverage", "/country_coverage", { quiet: true });
  const list = Object.entries(data.data ?? {})
    .filter(([, c]) => c.numbers && c.features.includes("sms") && /^[A-Z]{2}$/.test(c.code))
    .map(([name, c]) => ({ name, country: c.code }))
    .sort((x, y) => x.name.localeCompare(y.name));
  const out: MonthlyCandidate[] = [];
  for (const c of list) {
    const reqs = await retry(() => orderingRequirements(c.country));
    if (!reqs) {
      out.push({ ...c, sms: undefined, smsCalls: undefined });
      continue;
    }
    const sms = await offerFor(c.country, "sms", reqs);
    await pause(300);
    const smsCalls = await offerFor(c.country, "sms_calls", reqs);
    await pause(300);
    out.push({ ...c, sms, smsCalls });
  }
  return out;
}

/** What we pay Telnyx for the first month: the one-off charge can be higher than the monthly one. */
export function firstMonthUsd(o: Offer) {
  return Math.max(o.monthlyUsd, o.upfrontUsd);
}

/** Orders a number with the messaging profile and Call Control app attached. Ordering is async at Telnyx. */
export async function orderNumber(phoneE164: string, customerReference: string) {
  const e = env();
  const { data } = await tx<{ data: { id: string; status: string; phone_numbers?: { phone_number: string; requirements_met?: boolean }[] } }>("number-order", "/number_orders", {
    method: "POST",
    ref: customerReference,
    body: JSON.stringify({
      phone_numbers: [{ phone_number: phoneE164 }],
      connection_id: e.TELNYX_CALL_CONTROL_APP_ID,
      messaging_profile_id: e.TELNYX_MESSAGING_PROFILE_ID,
      customer_reference: customerReference,
    }),
  });
  return data.data;
}

export async function getNumberOrder(id: string) {
  const { data } = await tx<{ data: { id: string; status: "pending" | "success" | "failure" } }>("number-order-status", `/number_orders/${id}`, { ref: id });
  return data.data;
}

/** The phone-number resource id (not the order's line id). */
export async function findPhoneNumberId(phoneE164: string) {
  const { data } = await tx<{ data: { id: string; phone_number: string }[] }>(
    "find-number",
    `/phone_numbers?filter[phone_number]=${encodeURIComponent(phoneE164)}`,
    { ref: phoneE164 },
  );
  return data.data.find((n) => n.phone_number === phoneE164)?.id ?? null;
}

export async function releaseNumber(phoneNumberId: string) {
  await tx("release-number", `/phone_numbers/${phoneNumberId}`, { method: "DELETE", ref: phoneNumberId });
}

// ——— Call Control ———
function action(callControlId: string, cmd: string, body: object) {
  return tx(`call-${cmd}`, `/calls/${encodeURIComponent(callControlId)}/actions/${cmd}`, {
    method: "POST",
    ref: callControlId,
    body: JSON.stringify({ command_id: crypto.randomUUID(), ...body }),
  });
}

export const callControl = {
  answer: (id: string, clientState?: string) => action(id, "answer", clientState ? { client_state: clientState } : {}),
  transfer: (id: string, to: string, from?: string, clientState?: string) =>
    action(id, "transfer", { to, ...(from ? { from } : {}), timeout_secs: 25, ...(clientState ? { target_leg_client_state: clientState } : {}) }),
  hangup: (id: string) => action(id, "hangup", {}),
  speak: (id: string, text: string, clientState?: string) =>
    action(id, "speak", { payload: text, voice: "female", language: "en-US", ...(clientState ? { client_state: clientState } : {}) }),
  recordVoicemail: (id: string, clientState?: string) =>
    action(id, "record_start", {
      format: "mp3",
      channels: "single",
      play_beep: true,
      max_length: 120,
      timeout_secs: 5,
      transcription: true,
      ...(clientState ? { client_state: clientState } : {}),
    }),
};

export async function dial(to: string, from: string, clientState: string) {
  const e = env();
  const { data } = await tx<{ data: { call_control_id: string; call_session_id: string } }>("dial", "/calls", {
    method: "POST",
    ref: from,
    body: JSON.stringify({
      connection_id: e.TELNYX_CALL_CONTROL_APP_ID,
      to,
      from,
      timeout_secs: 30,
      time_limit_secs: 3600,
      client_state: clientState,
    }),
  });
  return data.data;
}

// ——— Outbound SMS ———
export type SentSms = {
  id: string;
  parts?: number;
  to?: { phone_number: string; status: string }[];
  cost?: { amount: string | number | null; currency: string } | null;
  errors?: { code: string; title?: string; detail?: string }[];
};

/**
 * POST /v2/messages. The number's messaging profile sends delivery updates (message.sent,
 * message.finalized) to our messaging webhook. `quiet`: the response holds the customer's text,
 * so only failures are logged here; the caller logs a summary without the text.
 */
export async function sendSms(from: string, to: string, text: string, idempotencyKey: string) {
  const { data } = await tx<{ data: SentSms }>("sms-send", "/messages", {
    method: "POST",
    ref: idempotencyKey,
    quiet: true,
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ from, to, text, type: "SMS", use_profile_webhooks: true }),
  });
  return data.data;
}

// ——— WebRTC ———
export async function createTelephonyCredential(userId: string) {
  const id = env().TELNYX_CREDENTIAL_CONNECTION_ID;
  if (!id) throw new Error("Browser calling is not set up (TELNYX_CREDENTIAL_CONNECTION_ID)");
  const { data } = await tx<{ data: { id: string; sip_username: string } }>("create-credential", "/telephony_credentials", {
    method: "POST",
    ref: userId,
    body: JSON.stringify({ connection_id: id, name: `numbunner-${userId}`, tag: "numbunner" }),
  });
  return data.data;
}

/** Returns the JWT as text (the endpoint replies text/plain). */
export async function credentialToken(credentialId: string) {
  const { data } = await tx<string>("credential-token", `/telephony_credentials/${credentialId}/token`, {
    method: "POST",
    raw: true,
    ref: credentialId,
  });
  return String(data).trim();
}

export async function downloadRecording(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Recording download failed: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

// ——— Webhook signature (Ed25519 over `${timestamp}|${rawBody}`, 5-minute window) ———
function publicKey(b64: string) {
  const der = Buffer.from(b64, "base64");
  const spki = der.length === 32 ? Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), der]) : der;
  return crypto.createPublicKey({ key: spki, format: "der", type: "spki" });
}

export function verifyTelnyxSignature(raw: string, sigB64: string | null, ts: string | null) {
  if (!sigB64 || !ts) return false;
  if (!Number.isFinite(Number(ts)) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  try {
    return crypto.verify(null, Buffer.from(`${ts}|${raw}`), publicKey(env().TELNYX_PUBLIC_KEY), Buffer.from(sigB64, "base64"));
  } catch {
    return false;
  }
}

export function encodeState(obj: object) {
  return Buffer.from(JSON.stringify(obj)).toString("base64");
}
export function decodeState<T>(b64: string | null | undefined): T | null {
  if (!b64) return null;
  try {
    return JSON.parse(Buffer.from(b64, "base64").toString("utf8")) as T;
  } catch {
    return null;
  }
}

/** Account balance in USD. GET /balance — not covered by our research notes; verify before relying on it. */
export async function balanceUsd() {
  const { data } = await tx<{ data: { balance: string; available_credit?: string } }>("balance", "/balance");
  return Number(data.data.available_credit ?? data.data.balance);
}
