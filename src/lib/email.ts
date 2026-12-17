import "server-only";
import { Resend } from "resend";
import { env } from "@/lib/env";
import { formatNaira } from "@/lib/money";
import { formatLongDay, formatPhone } from "@/lib/format";

let client: Resend | null = null;
function resend() {
  client ??= new Resend(env().RESEND_API_KEY);
  return client;
}

function layout(heading: string, paragraphs: string[], cta?: { label: string; href: string }, footer?: string) {
  const p = paragraphs.map((t) => `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:#3D4A5C">${t}</p>`).join("");
  const button = cta
    ? `<p style="margin:24px 0"><a href="${cta.href}" style="display:inline-block;background:#1D4ED8;color:#FFFFFF;padding:12px 20px;border-radius:8px;font-weight:600;text-decoration:none">${cta.label}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#F4F6F9;font-family:system-ui,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 16px">
<p style="margin:0 0 24px;font-size:20px;font-weight:600;color:#0F172A">Numbunner</p>
<div style="background:#FFFFFF;border:1px solid #DCE2EA;border-radius:12px;padding:32px">
<h1 style="margin:0 0 16px;font-size:24px;line-height:30px;color:#0F172A">${heading}</h1>${p}${button}</div>
${footer ? `<p style="margin:24px 0 0;font-size:14px;line-height:21px;color:#546273">${footer}</p>` : ""}
<p style="margin:${footer ? "8px" : "24px"} 0 0;font-size:14px;color:#546273">© 2026 Numbunner. Registered in Nigeria.</p></div></body></html>`;
}

type SendOptions = { headers?: Record<string, string>; idempotencyKey?: string };

/** Sends one email. Never throws; returns whether Resend accepted it. */
async function send(to: string, subject: string, html: string, opts: SendOptions = {}) {
  try {
    const { error } = await resend().emails.send(
      { from: env().EMAIL_FROM, to, subject, html, ...(opts.headers ? { headers: opts.headers } : {}) },
      opts.idempotencyKey ? { idempotencyKey: opts.idempotencyKey } : undefined,
    );
    if (error) console.error("[email]", subject, error.message);
    return !error;
  } catch (e) {
    console.error("[email]", subject, e);
    return false;
  }
}

/** For lib/followups.ts: the shared layout and sender. */
export { layout as emailLayout, send as sendEmail };

const url = (path: string) => `${env().APP_URL}${path}`;

export const emails = {
  welcome: (to: string, name: string) =>
    send(to, "Welcome to Numbunner", layout(`Welcome, ${name}`, [
      "Your account is ready. You can get a one-time code in about a minute, or rent a number by the month.",
    ], { label: "Get your first number", href: url("/buy") })),

  topupReceipt: (to: string, amountKobo: number, method: string, balanceKobo: number) =>
    send(to, `Receipt: ${formatNaira(amountKobo)} added to your wallet`, layout("Top-up received", [
      `We added ${formatNaira(amountKobo)} to your wallet by ${method}.`,
      `Your balance is now ${formatNaira(balanceKobo)}.`,
    ], { label: "See your wallet", href: url("/wallet") })),

  otpRefund: (to: string, app: string, amountKobo: number) =>
    send(to, `Refunded ${formatNaira(amountKobo)}: no ${app} code arrived`, layout("Your money is back in your wallet", [
      `No ${app} code arrived within the time limit, so we refunded ${formatNaira(amountKobo)} to your wallet.`,
      "You can try again with a different country. Countries with more numbers ready usually deliver faster.",
    ], { label: "Try again", href: url("/quick-otp") })),

  renewalReminder: (to: string, phone: string, renewsAt: string, priceKobo: number, balanceKobo: number) =>
    send(to, `Your number ${formatPhone(phone)} renews on ${formatLongDay(renewsAt)}`, layout("Renewal in 3 days", [
      `${formatPhone(phone)} renews on ${formatLongDay(renewsAt)} for ${formatNaira(priceKobo)}.`,
      balanceKobo >= priceKobo
        ? `Your wallet has ${formatNaira(balanceKobo)}, which covers it.`
        : `Your wallet has ${formatNaira(balanceKobo)}. Top up at least ${formatNaira(priceKobo - balanceKobo)} to keep the number.`,
    ], { label: "Top up your wallet", href: url("/wallet") })),

  renewalFailed: (to: string, phone: string, priceKobo: number, graceUntil: string) =>
    send(to, `Action needed: we couldn’t renew ${formatPhone(phone)}`, layout("We couldn’t renew your number", [
      `Your wallet didn’t have ${formatNaira(priceKobo)} to renew ${formatPhone(phone)}.`,
      `We’ll keep the number until ${formatLongDay(graceUntil)}. Top up before then and it renews automatically.`,
    ], { label: "Top up now", href: url("/wallet") })),

  numberReleased: (to: string, phone: string) =>
    send(to, `${formatPhone(phone)} has been released`, layout("Your number has been released", [
      `We released ${formatPhone(phone)} because it wasn’t renewed within 3 days. It no longer receives SMS or calls.`,
    ], { label: "Get a new number", href: url("/buy") })),

  codeCopy: (to: string, phone: string, body: string) =>
    send(to, `New SMS on ${formatPhone(phone)}`, layout("New message", [body.replace(/</g, "&lt;")])),

  referralEarned: (to: string, amountKobo: number) =>
    send(to, `You earned ${formatNaira(amountKobo)}: a friend you referred bought a number`, layout(`You earned ${formatNaira(amountKobo)}`, [
      `Someone who signed up with your referral link just bought their first number, so we’ve added ${formatNaira(amountKobo)} to your referral earnings.`,
      "You can withdraw your earnings to your bank account from the referrals page.",
    ], { label: "See your referrals", href: url("/referrals") })),

  payoutPaid: (to: string, amountKobo: number) =>
    send(to, `We’ve sent you ${formatNaira(amountKobo)}`, layout("Your referral earnings are on the way", [
      `We’ve sent ${formatNaira(amountKobo)} to your bank account. Bank transfers usually arrive within a few minutes.`,
      "Thanks for telling people about Numbunner.",
    ], { label: "See your referrals", href: url("/referrals") })),

  adminAlert: (subject: string, lines: string[]) => {
    const to = env().ADMIN_ALERT_EMAIL;
    return to ? send(to, `[Numbunner admin] ${subject}`, layout(subject, lines)) : Promise.resolve();
  },
};

export async function emailForUser(userId: string) {
  const { admin } = await import("@/lib/supabase/admin");
  const { data } = await admin().auth.admin.getUserById(userId);
  return data.user?.email ?? null;
}
