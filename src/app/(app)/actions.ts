"use server";

import crypto from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { admin } from "@/lib/supabase/admin";
import { allow } from "@/lib/ratelimit";
import { buyOtp, cancelOtp, swapOtp, reportOtp } from "@/lib/otp-service";
import { buyNumber, renewNow, quoteNumber } from "@/lib/numbers-service";
import { initializeTransaction, paystackFeeKobo, createCustomer, createDedicatedAccount, type Channel } from "@/lib/providers/paystack";
import { getBalance } from "@/lib/wallet";
import { emails } from "@/lib/email";
import { releaseNumber } from "@/lib/providers/telnyx";
import { NAIRA } from "@/lib/money";

export type ActionState = { ok?: boolean; error?: string; fieldErrors?: Record<string, string>; message?: string; secret?: string };

const uuid = z.uuid();
const appUrl = () => process.env.APP_URL ?? "http://localhost:3000";

type PayMethod = "card" | "bank_transfer" | "ussd";
const CHANNELS: Record<PayMethod, Channel[]> = { card: ["card"], bank_transfer: ["bank_transfer"], ussd: ["ussd"] };

/** Paystack checkout for `creditKobo`. The shown fee is added on top; the wallet gets exactly creditKobo. */
async function startCheckout(
  user: { id: string; email: string },
  creditKobo: number,
  method: PayMethod,
  purpose: "topup" | "number" | "otp",
  payload: Record<string, unknown>,
): Promise<never> {
  const fee = paystackFeeKobo(creditKobo);
  const reference = `nm_${purpose}_${crypto.randomUUID().replace(/-/g, "")}`;
  const { error } = await admin()
    .from("payments")
    .insert({ reference, user_id: user.id, amount_kobo: creditKobo, purpose, payload: { ...payload, charge_kobo: creditKobo + fee, fee_kobo: fee } });
  // Never send someone to pay if we couldn't record the payment first.
  if (error) throw new Error(`Couldn’t record the payment before checkout: ${error.message}`);
  const init = await initializeTransaction({
    email: user.email,
    amountKobo: creditKobo + fee,
    reference,
    callbackUrl: `${appUrl()}/pay/return`,
    channels: CHANNELS[method],
    metadata: { user_id: user.id, purpose, credit_kobo: creditKobo, fee_kobo: fee },
  });
  redirect(init.authorization_url);
}

// ───────────── Quick OTP ─────────────
const otpSchema = z.object({
  service: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  country: z.string().regex(/^[A-Z]{2}$/),
  pay: z.enum(["wallet", "card"]),
});

export async function buyOtpAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser("/quick-otp");
  const parsed = otpSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Pick an app and a country first." };
  if (!(await allow(`otp:buy:${user.id}`, 6, 60)) || !(await allow(`otp:buy:hour:${user.id}`, 40, 3600))) {
    return { error: "You’re buying numbers very quickly. Wait a minute and try again." };
  }
  const { service, country, pay } = parsed.data;

  if (pay === "card") {
    const { data: row } = await admin().from("price_list").select("price_kobo").eq("service", service).eq("country", country).eq("active", true).maybeSingle();
    if (!row) return { error: "That app and country isn’t available right now." };
    await startCheckout(user, Number(row.price_kobo), "card", "otp", { otp: { service, country } });
  }

  const result = await buyOtp(user.id, service, country);
  if (!result.ok) return { error: result.error };
  redirect(`/quick-otp/${result.orderId}`);
}

export async function cancelOtpAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = uuid.safeParse(form.get("order_id"));
  if (!id.success) return { error: "Order not found." };
  const r = await cancelOtp(user.id, id.data);
  if (!r.ok) return { error: r.error };
  revalidatePath(`/quick-otp/${id.data}`);
  return { ok: true };
}

export async function swapOtpAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = uuid.safeParse(form.get("order_id"));
  if (!id.success) return { error: "Order not found." };
  if (!(await allow(`otp:swap:${user.id}`, 5, 60))) return { error: "Wait a moment before switching again." };
  const r = await swapOtp(user.id, id.data);
  if (!r.ok) return { error: r.error };
  revalidatePath(`/quick-otp/${id.data}`);
  return { ok: true, message: "You have a new number. Enter it in the app." };
}

export async function reportOtpAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = uuid.safeParse(form.get("order_id"));
  const note = String(form.get("note") ?? "").trim();
  if (!id.success) return { error: "Order not found." };
  if (note.length < 5) return { fieldErrors: { note: "Tell us briefly what happened, e.g. “the app said the code was wrong”." } };
  const r = await reportOtp(user.id, id.data, note);
  if (!r.ok) return { error: r.error };
  return { ok: true, message: "Thanks. We’ll check the message log and email you within one working day." };
}

// ───────────── Monthly numbers ─────────────
const numberSchema = z.object({
  country: z.string().regex(/^[A-Z]{2}$/),
  plan: z.enum(["sms", "sms_calls"]),
  phone: z.string().regex(/^\+\d{8,15}$/, "Pick a number from the list."),
  months: z.coerce.number().pipe(z.union([z.literal(1), z.literal(3), z.literal(12)])),
  pay: z.enum(["wallet", "card", "bank_transfer"]),
});

export async function buyNumberAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser("/buy");
  const parsed = numberSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your choices and try again." };
  if (!(await allow(`number:buy:${user.id}`, 5, 300))) return { error: "Too many attempts. Wait a few minutes." };
  const { pay, ...purchase } = parsed.data;

  if (pay !== "wallet") {
    const quote = await quoteNumber(purchase);
    if (!quote) return { error: "That plan isn’t available for this country." };
    await startCheckout(user, quote.total, pay, "number", { number: purchase });
  }

  const r = await buyNumber(user.id, purchase, crypto.randomUUID());
  if (!r.ok) return { error: r.error };
  redirect(`/numbers/${r.numberId}?new=1&paid=${r.totalKobo}`);
}

export async function renewNumberAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = uuid.safeParse(form.get("number_id"));
  if (!id.success) return { error: "Number not found." };
  const r = await renewNow(user.id, id.data);
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard");
  return { ok: true };
}

const settingsSchema = z.object({
  number_id: z.uuid(),
  browser_answer: z.literal("on").optional(),
  voicemail: z.literal("on").optional(),
  auto_renew: z.literal("on").optional(),
  forward_enabled: z.literal("on").optional(),
  forward_to: z.string().optional(),
});

export async function updateNumberSettingsAction(_: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  const parsed = settingsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Something went wrong. Reload the page and try again." };
  const d = parsed.data;
  const update: Record<string, unknown> = {};
  if (form.has("forward_to")) {
    let forward: string | null = null;
    if (d.forward_enabled) {
      const phone = (d.forward_to ?? "").replace(/[\s-]/g, "").replace(/^\+234/, "0");
      if (!/^0[789][01]\d{8}$/.test(phone)) return { fieldErrors: { forward_to: "Enter all 11 digits, e.g. 0803 555 0192" } };
      forward = `+234${phone.slice(1)}`;
    }
    update.forward_to = forward;
  }
  if (form.has("browser_answer_present")) update.browser_answer = Boolean(d.browser_answer);
  if (form.has("voicemail_present")) update.voicemail = Boolean(d.voicemail);
  if (form.has("auto_renew_present")) update.auto_renew = Boolean(d.auto_renew);
  const supabase = await createClient(); // RLS + column grants: only these fields, only own numbers
  const { error } = await supabase.from("numbers").update(update).eq("id", d.number_id);
  if (error) return { error: "We couldn’t save your settings. Try again." };
  revalidatePath(`/numbers/${d.number_id}`, "layout");
  return { ok: true, message: "Saved." };
}

export async function deleteVoicemailAction(form: FormData) {
  await requireUser();
  const id = uuid.safeParse(form.get("call_id"));
  if (!id.success) return;
  const supabase = await createClient();
  const { data: call } = await supabase.from("calls").select("id, number_id, recording_path").eq("id", id.data).maybeSingle();
  if (!call) return;
  if (call.recording_path) await admin().storage.from("recordings").remove([call.recording_path]);
  await admin().from("calls").update({ recording_path: null, transcript: null, deleted_at: new Date().toISOString() }).eq("id", call.id);
  revalidatePath(`/numbers/${call.number_id}/calls`);
}

// ───────────── Wallet ─────────────
const topUpSchema = z.object({
  amount: z.string(),
  pay: z.enum(["card", "bank_transfer", "ussd"]),
});

export async function topUpAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser("/wallet");
  const parsed = topUpSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Choose an amount and how to pay." };
  const naira = Number(parsed.data.amount.replace(/[₦,\s]/g, ""));
  if (!Number.isInteger(naira) || naira < 500) return { fieldErrors: { amount: "Enter at least ₦500, in whole naira." } };
  if (naira > 1_000_000) return { fieldErrors: { amount: "The most you can add at once is ₦1,000,000." } };
  if (!(await allow(`topup:${user.id}`, 10, 600))) return { error: "Too many top-ups started. Wait a few minutes." };
  await startCheckout(user, naira * NAIRA, parsed.data.pay, "topup", {});
  return {};
}

/** Assign a dedicated Wema Bank account number, after the user agrees. */
export async function assignAccountAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser("/wallet");
  if (form.get("consent") !== "on") return { fieldErrors: { consent: "Tick the box so we can create the account in your name." } };
  if (!(await allow(`dva:${user.id}`, 3, 3600))) return { error: "Please wait a while before trying again." };
  const [first, ...rest] = user.profile.full_name.trim().split(/\s+/);
  if (!first || !rest.length) return { error: "Add your first and last name in Settings first. The bank needs both." };
  if (!user.profile.phone) return { error: "Add your phone number in Settings first. The bank needs it." };
  const db = admin();
  try {
    const { data: existing } = await db.from("payment_accounts").select("paystack_customer_code").eq("user_id", user.id).maybeSingle();
    const code =
      existing?.paystack_customer_code ??
      (await createCustomer({ email: user.email, firstName: first, lastName: rest.join(" "), phone: `+234${user.profile.phone.slice(1)}` })).customer_code;
    await db.from("payment_accounts").upsert({ user_id: user.id, paystack_customer_code: code, consented_at: new Date().toISOString() });
    const acct = await createDedicatedAccount(code);
    await db
      .from("payment_accounts")
      .update({ account_number: acct.account_number, account_name: acct.account_name, bank_name: acct.bank.name })
      .eq("user_id", user.id);
  } catch (e) {
    console.error("[dva]", e);
    return { error: "The bank didn’t create your account number just now. Try again in a few minutes, or pay by card." };
  }
  revalidatePath("/wallet");
  return { ok: true };
}

// ───────────── Settings ─────────────
const profileSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name."),
  phone: z
    .string()
    .transform((p) => p.replace(/[\s-]/g, "").replace(/^\+234/, "0"))
    .refine((p) => /^0[789][01]\d{8}$/.test(p), "Enter all 11 digits, e.g. 0803 555 0192"),
  country: z.string().trim().min(2, "Enter your country."),
});

export async function updateProfileAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { fieldErrors };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update(parsed.data).eq("id", user.id);
  if (error) return { error: "We couldn’t save your details. Try again." };
  revalidatePath("/settings");
  return { ok: true, message: "Saved." };
}

export async function updatePrefAction(form: FormData) {
  const user = await requireUser();
  const key = z.enum(["copy_codes", "renewal_reminders", "low_balance", "tips"]).safeParse(form.get("key"));
  if (!key.success) return;
  const supabase = await createClient();
  const patch: Record<string, unknown> = {};
  patch[key.data] = form.get("value") === "on";
  await supabase.from("notification_prefs").update(patch).eq("user_id", user.id);
  revalidatePath("/settings");
}

export async function signOutOthersAction(): Promise<ActionState> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) return { error: "We couldn’t sign out your other devices. Try again." };
  return { ok: true, message: "Other devices are signed out." };
}

export async function createApiKeyAction(): Promise<ActionState> {
  const user = await requireUser();
  if (!(await allow(`apikey:${user.id}`, 5, 3600))) return { error: "You’ve made several keys already. Try again later." };
  const secret = `nm_live_${crypto.randomBytes(24).toString("base64url")}`;
  const hashed = crypto.createHash("sha256").update(secret).digest("hex");
  const db = admin();
  await db.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("user_id", user.id).is("revoked_at", null);
  await db.from("api_keys").insert({ user_id: user.id, hashed_key: hashed, last4: secret.slice(-4) });
  revalidatePath("/settings");
  return { ok: true, secret };
}

export async function deleteAccountAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "DELETE") {
    return { fieldErrors: { confirm: "Type DELETE in capitals to confirm." } };
  }
  const db = admin();
  const balance = await getBalance(user.id);
  const { data: nums } = await db.from("numbers").select("id, provider_number_id").eq("user_id", user.id).neq("status", "released");
  for (const n of nums ?? []) {
    if (n.provider_number_id) await releaseNumber(n.provider_number_id).catch((e) => console.error("[delete account] release", e));
  }
  await emails.adminAlert("Account deleted: refund due", [
    `User ${user.id} (${user.email}) deleted their account.`,
    `Wallet balance to refund to their bank within 5 working days: ${balance} kobo.`,
  ]);
  // Keep a record of money owed before the cascade removes the wallet.
  await db.from("provider_logs").insert({ provider: "numbunner", action: "account-deleted", ref: user.id, status: 200, body: { balance_kobo: balance, email: user.email } });
  await db.auth.admin.deleteUser(user.id);
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/?deleted=1");
}


/** Send a text from a Canadian monthly number. Charged per part from the wallet; refunded if it fails. */
export async function sendTextAction(_prev: ActionState, form: FormData): Promise<ActionState & { balanceKobo?: number }> {
  const user = await requireUser();
  const parsed = z
    .object({ number_id: uuid, to: z.string().max(200), text: z.string().max(1200) })
    .safeParse({ number_id: form.get("number_id"), to: form.get("to") ?? "", text: form.get("text") ?? "" });
  if (!parsed.success) return { error: "Check the number and message, then try again." };
  const { sendText } = await import("@/lib/sms-service");
  const r = await sendText(user.id, parsed.data.number_id, parsed.data.to, parsed.data.text);
  if (!r.ok) return r.field ? { fieldErrors: { [r.field]: r.error } } : { error: r.error };
  return { ok: true, message: "Sent.", balanceKobo: r.balanceKobo };
}
