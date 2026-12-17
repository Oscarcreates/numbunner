import "server-only";
import crypto from "node:crypto";
import { admin } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { emailLayout, sendEmail } from "@/lib/email";
import { formatNaira } from "@/lib/money";
import { cheapestOtpKobo } from "@/lib/catalog-data";
import { SUPPORT_WHATSAPP, whatsappLink } from "@/lib/support";

/**
 * Follow-up emails for people who signed up but haven't bought anything.
 * pg_cron calls /api/cron/followups every 5 minutes; each run sends at most one email per person.
 *
 * Two tracks:
 *   - not confirmed yet: a fresh sign-in link (opening it confirms the email)
 *   - confirmed, nothing bought: how Quick OTP works, then help, then a last nudge
 * Anyone who starts a checkout, buys a code or a number, or turns the emails off gets no more.
 */

const MIN = 60_000;
const HOUR = 60 * MIN;

type Step = { key: string; after: number };
const CONFIRM_STEPS: Step[] = [
  { key: "confirm-1", after: 15 * MIN },
  { key: "confirm-2", after: 6 * HOUR },
];
const START_STEPS: Step[] = [
  { key: "start-1", after: 15 * MIN },
  { key: "start-2", after: 6 * HOUR },
  { key: "start-3", after: 48 * HOUR },
];

const MAX_AGE = 7 * 24 * HOUR; // never email anyone who signed up more than a week ago
const LATE_LIMIT = 3 * 24 * HOUR; // a step more than 3 days overdue is skipped, not sent
const GAP = 3 * HOUR; // at least 3 hours between two follow-ups to the same person
const PER_RUN = 40;

const url = (path: string) => `${env().APP_URL}${path}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Unsubscribe token: an HMAC of the user id, so links can't be forged for other people. */
export function unsubscribeToken(userId: string) {
  return crypto.createHmac("sha256", env().SUPABASE_SERVICE_ROLE_KEY).update(`unsubscribe:${userId}`).digest("base64url").slice(0, 32);
}
export function validUnsubscribe(userId: string, token: string) {
  const want = Buffer.from(unsubscribeToken(userId));
  const got = Buffer.from(token);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

export type Person = { id: string; email: string; name: string; confirmed: boolean; createdAt: number };

/** The subject, body and headers of one follow-up (exported for previews and tests). */
export async function followupEmail(step: string, p: Person, fromKobo: number | null) {
  const name = esc(p.name);
  const codesFrom = fromKobo ? `Codes start at ${formatNaira(fromKobo)}. ` : "";
  const query = `u=${p.id}&t=${unsubscribeToken(p.id)}`;
  const footer = `You’re getting this because you signed up at numbunner.online. <a href="${url(`/unsubscribe?${query}`)}" style="color:#546273">Stop these emails</a>.`;
  const help = `Questions? <a href="${whatsappLink()}" style="color:#1D4ED8">Chat with us on WhatsApp</a> at +${SUPPORT_WHATSAPP.replace(/^234(\d{3})(\d{3})(\d{4})$/, "234 $1 $2 $3")}.`;
  const headers = {
    "List-Unsubscribe": `<${url(`/api/email/unsubscribe?${query}`)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };

  if (step.startsWith("confirm")) {
    const { data, error } = await admin().auth.admin.generateLink({ type: "magiclink", email: p.email });
    if (error || !data.properties?.hashed_token) throw new Error(`generateLink: ${error?.message ?? "no token"}`);
    const link = url(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink&next=/dashboard`);
    const first = step === "confirm-1";
    return {
      headers,
      subject: first ? "Confirm your email to finish signing up" : "Your Numbunner account is waiting",
      html: emailLayout(
        first ? `One step left, ${name}` : `Your account is almost ready, ${name}`,
        [
          `Tap the button to confirm ${esc(p.email)} and sign in. Then you can get a foreign number for SMS codes and calls, paid in naira.`,
          first
            ? "This button replaces the link in our first email, in case it expired or went to spam."
            : `${codesFrom}If no code arrives within 20 minutes, the money goes back to your wallet.`,
          help,
        ],
        { label: "Confirm and sign in", href: link },
        footer,
      ),
    };
  }

  if (step === "start-1") {
    return {
      headers,
      subject: "Get your first code in about a minute",
      html: emailLayout(
        `Ready when you are, ${name}`,
        [
          "Here’s how Quick OTP works: choose the app, choose a country, and we give you a number. The code shows on screen, usually within a minute.",
          `${codesFrom}If no code arrives within 20 minutes, the money goes back to your wallet automatically.`,
          "Top up your wallet by card, bank transfer or USSD. There are no monthly fees.",
        ],
        { label: "Get a code", href: url("/quick-otp") },
        footer,
      ),
    };
  }

  if (step === "start-2") {
    return {
      headers,
      subject: "Need a hand with your first number?",
      html: emailLayout(
        "Stuck on something?",
        [
          "Most people use Numbunner for WhatsApp, Telegram, Google and PayPal codes. If your app isn’t listed, choose “Any other app”.",
          "Need a number you keep? Monthly numbers receive SMS and calls for as long as you renew them.",
          help,
        ],
        { label: "Get a code", href: url("/quick-otp") },
        footer,
      ),
    };
  }

  return {
    headers,
    subject: "Still need a foreign number?",
    html: emailLayout(
      "Still need a foreign number?",
      [
        "Your account is set up. Top up any amount and get a code in about a minute.",
        "Your money is safe: if no code arrives in 20 minutes, it goes back to your wallet, and you can use it any time.",
        `This is the last of these emails. ${help}`,
      ],
      { label: "Top up your wallet", href: url("/wallet") },
      footer,
    ),
  };
}

async function recentPeople(now: number): Promise<Person[]> {
  const db = admin();
  const users: Person[] = [];
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    for (const u of data.users) {
      const createdAt = Date.parse(u.created_at);
      if (!u.email || now - createdAt > MAX_AGE) continue;
      const meta = (u.user_metadata ?? {}) as { full_name?: string };
      users.push({ id: u.id, email: u.email, name: (meta.full_name ?? "").trim().split(/\s+/)[0] || "there", confirmed: !!u.email_confirmed_at, createdAt });
    }
    if (data.users.length < 1000) break;
  }
  return users;
}

/** Ids among `ids` with any activity in the tables that mean “they’ve started using it”. */
async function activeIds(ids: string[]) {
  const db = admin();
  const seen = new Set<string>();
  const tables = ["admins", "payments", "otp_orders", "numbers", "wallet_transactions"] as const;
  const results = await Promise.all(tables.map((t) => db.from(t).select("user_id").in("user_id", ids)));
  for (const { data, error } of results) {
    if (error) throw new Error(`activity: ${error.message}`);
    for (const r of data ?? []) seen.add(r.user_id as string);
  }
  const { data: prefs, error } = await db.from("notification_prefs").select("user_id").in("user_id", ids).eq("tips", false);
  if (error) throw new Error(`prefs: ${error.message}`);
  for (const r of prefs ?? []) seen.add(r.user_id as string);
  return seen;
}

/** `only` and `now` are for tests: limit the run to these user ids, and pretend it’s later. pg_cron passes neither. */
export async function runFollowups({ only, now = Date.now() }: { only?: string[]; now?: number } = {}) {
  const db = admin();
  const people = (await recentPeople(now)).filter((p) => !only || only.includes(p.id));
  if (!people.length) return { checked: 0, sent: 0 };

  const ids = people.map((p) => p.id);
  const [active, { data: history, error }] = await Promise.all([
    activeIds(ids),
    db.from("followups").select("user_id, step, status, created_at").in("user_id", ids),
  ]);
  if (error) throw new Error(`followups: ${error.message}`);

  const byUser = new Map<string, { steps: Set<string>; lastSent: number }>();
  for (const h of history ?? []) {
    const rec = byUser.get(h.user_id) ?? { steps: new Set<string>(), lastSent: 0 };
    rec.steps.add(h.step);
    if (h.status !== "skipped") rec.lastSent = Math.max(rec.lastSent, Date.parse(h.created_at));
    byUser.set(h.user_id, rec);
  }

  let fromKobo: number | null = null;
  try {
    fromKobo = await cheapestOtpKobo();
  } catch {
    fromKobo = null;
  }

  let sent = 0;
  let failed = 0;
  for (const p of people) {
    if (sent + failed >= PER_RUN) break;
    if (active.has(p.id)) continue;

    const age = now - p.createdAt;
    const due = (p.confirmed ? START_STEPS : CONFIRM_STEPS).filter((s) => age >= s.after);
    if (!due.length) continue;
    const step = due[due.length - 1];
    const rec = byUser.get(p.id) ?? { steps: new Set<string>(), lastSent: 0 };
    if (rec.steps.has(step.key) || now - rec.lastSent < GAP) continue;

    // Earlier steps that were never sent are skipped, so nobody gets a pile of emails at once.
    const skip = due.slice(0, -1).filter((s) => !rec.steps.has(s.key)).map((s) => ({ user_id: p.id, step: s.key, status: "skipped" }));
    if (age - step.after > LATE_LIMIT) skip.push({ user_id: p.id, step: step.key, status: "skipped" });
    if (skip.length) await db.from("followups").upsert(skip, { onConflict: "user_id,step", ignoreDuplicates: true });
    if (age - step.after > LATE_LIMIT) continue;

    // Claim the step first: a second run at the same time can't send it again.
    const { error: claimError } = await db.from("followups").insert({ user_id: p.id, step: step.key, status: "sending" });
    if (claimError) continue;

    let ok = false;
    try {
      const m = await followupEmail(step.key, p, fromKobo);
      ok = await sendEmail(p.email, m.subject, m.html, { headers: m.headers, idempotencyKey: `followup/${p.id}/${step.key}` });
    } catch (e) {
      console.error("[followups]", step.key, e instanceof Error ? e.message : e);
    }
    await db.from("followups").update({ status: ok ? "sent" : "failed" }).eq("user_id", p.id).eq("step", step.key);
    if (ok) sent++;
    else failed++;
    await new Promise((r) => setTimeout(r, 300)); // stay under Resend's rate limit
  }
  return { checked: people.length, sent, failed };
}
