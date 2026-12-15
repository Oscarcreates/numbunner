"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { admin } from "@/lib/supabase/admin";
import { allow } from "@/lib/ratelimit";
import { emails } from "@/lib/email";
import { REF_CODE, REF_COOKIE } from "@/lib/referrals";
import { PIXEL_COOKIE } from "@/lib/meta-pixel";

export type AuthState = {
  error?: string;
  fields?: Record<string, string>;
  fieldErrors?: Record<string, string>;
  sent?: boolean;
  email?: string;
};

async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

function appUrl() {
  return process.env.APP_URL ?? "http://localhost:3000";
}

function safeNext(next: FormDataEntryValue | null) {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/dashboard";
}

const NG_PHONE = /^0[789][01]\d{8}$/;
const normalisePhone = (p: string) => p.replace(/[\s-]/g, "").replace(/^\+234/, "0");

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const identifier = String(form.get("identifier") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const fields = { identifier };

  if (!identifier) return { fields, fieldErrors: { identifier: "Enter your email or phone number." } };
  if (!password) return { fields, fieldErrors: { password: "Enter your password." } };

  const ip = await clientIp();
  if (!(await allow(`signin:ip:${ip}`, 20, 600)) || !(await allow(`signin:id:${identifier.toLowerCase()}`, 8, 600))) {
    return { fields, error: "Too many attempts. Wait 10 minutes, or reset your password." };
  }

  let email = identifier;
  if (!identifier.includes("@")) {
    const phone = normalisePhone(identifier);
    if (!NG_PHONE.test(phone)) {
      return { fields, fieldErrors: { identifier: "Enter an email, or an 11-digit phone number like 0803 555 0192." } };
    }
    const { data: p } = await admin().from("profiles").select("id").eq("phone", phone).maybeSingle();
    const found = p ? (await admin().auth.admin.getUserById(p.id)).data.user?.email : null;
    if (!found) return { fields, error: "That email or password isn’t right. Check them and try again." };
    email = found;
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code === "email_not_confirmed") {
      return { fields, error: "Confirm your email first. We’ve sent you a link; check your spam folder too." };
    }
    return { fields, error: "That email or password isn’t right. Check them and try again." };
  }
  redirect(safeNext(form.get("next")));
}

const signUpSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name."),
  email: z.email("Enter an email address like name@example.com."),
  phone: z
    .string()
    .transform(normalisePhone)
    .refine((v) => NG_PHONE.test(v), "Enter all 11 digits, e.g. 0803 555 0192"),
  password: z
    .string()
    .min(8, "Use at least 8 characters.")
    .refine((v) => /\d/.test(v), "Add at least one number."),
  terms: z.literal("on", { error: "Tick the box to agree to the Terms of use and Privacy policy." }),
});

export async function signUp(_: AuthState, form: FormData): Promise<AuthState> {
  const raw = Object.fromEntries(["full_name", "email", "phone", "password", "terms"].map((k) => [k, String(form.get(k) ?? "")]));
  const fields = { full_name: raw.full_name, email: raw.email, phone: raw.phone };
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fields, fieldErrors };
  }
  if (!(await allow(`signup:ip:${await clientIp()}`, 5, 3600))) {
    return { fields, error: "Too many new accounts from this connection. Try again in an hour." };
  }
  const { data: taken } = await admin().from("profiles").select("id").eq("phone", parsed.data.phone).maybeSingle();
  if (taken) return { fields, fieldErrors: { phone: "This number is already on an account. Sign in instead." } };

  // Referral link remembered by /r/<code>. The database ignores unknown codes.
  const jar = await cookies();
  const rawRef = jar.get(REF_COOKIE)?.value ?? "";
  const ref = REF_CODE.test(rawRef) ? rawRef : null;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.full_name, phone: parsed.data.phone, ...(ref ? { ref } : {}) },
      emailRedirectTo: `${appUrl()}/auth/confirm?next=/dashboard`,
    },
  });
  if (error) {
    if (error.code === "user_already_exists") return { fields, fieldErrors: { email: "There’s already an account with this email. Sign in instead." } };
    if (error.code === "weak_password") return { fields, fieldErrors: { password: "Choose a stronger password." } };
    return { fields, error: "We couldn’t create your account. Please try again." };
  }
  if (ref) jar.delete(REF_COOKIE);
  await emails.welcome(parsed.data.email, parsed.data.full_name.split(" ")[0]);
  // Tell the browser to send Meta's CompleteRegistration event on the next page it shows.
  (await cookies()).set(PIXEL_COOKIE, `signup_${data.user?.id ?? crypto.randomUUID()}`, { path: "/", maxAge: 600, sameSite: "lax", httpOnly: false });
  if (data.session) redirect("/dashboard");
  return { sent: true, email: parsed.data.email };
}

export async function sendEmailCode(_: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "").trim();
  if (!z.email().safeParse(email).success) return { fields: { email }, fieldErrors: { email: "Enter an email address like name@example.com." } };
  if (!(await allow(`otp:email:${email.toLowerCase()}`, 3, 600))) return { fields: { email }, error: "We’ve sent several codes already. Wait 10 minutes." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) return { fields: { email }, error: "We couldn’t send a code to that email. Check it, or create an account." };
  return { sent: true, email };
}

export async function verifyEmailCode(_: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "");
  const token = String(form.get("token") ?? "").replace(/\s/g, "");
  if (!/^\d{6,8}$/.test(token)) return { sent: true, email, fieldErrors: { token: "Enter the code from the email. It’s 6 digits." } };
  if (!(await allow(`otp:verify:${email.toLowerCase()}`, 6, 600))) return { sent: true, email, error: "Too many tries. Ask for a new code in 10 minutes." };
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error) return { sent: true, email, fieldErrors: { token: "That code didn’t work. Check it, or ask for a new one." } };
  redirect(safeNext(form.get("next")));
}

export async function sendPasswordReset(_: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "").trim();
  if (!z.email().safeParse(email).success) return { fields: { email }, fieldErrors: { email: "Enter an email address like name@example.com." } };
  if (await allow(`reset:${email.toLowerCase()}`, 3, 3600)) {
    const supabase = await createClient();
    await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${appUrl()}/auth/confirm?next=/reset-password` });
  }
  // Same answer whether or not the account exists.
  return { sent: true, email };
}

export async function updatePassword(_: AuthState, form: FormData): Promise<AuthState> {
  const password = String(form.get("password") ?? "");
  if (password.length < 8 || !/\d/.test(password)) {
    return { fieldErrors: { password: "Use at least 8 characters, including a number." } };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "Your reset link has expired. Ask for a new one." };
  redirect("/dashboard");
}

export async function signInWithGoogle(form: FormData) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${appUrl()}/auth/callback?next=${encodeURIComponent(safeNext(form.get("next")))}` },
  });
  if (error || !data.url) redirect("/sign-in?error=google");
  redirect(data.url);
}
