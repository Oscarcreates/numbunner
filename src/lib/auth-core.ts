import "server-only";
import { z } from "zod";
import { admin } from "@/lib/supabase/admin";
import { allow } from "@/lib/ratelimit";

/** Checks shared by the website's forms and the app's sign-in and sign-up. */

export const NG_PHONE = /^0[789][01]\d{8}$/;
export const normalisePhone = (p: string) => p.replace(/[\s-]/g, "").replace(/^\+234/, "0");

export type CoreResult<T> = ({ ok: true } & T) | { ok: false; error?: string; fieldErrors?: Record<string, string> };

/** Email or Nigerian phone → the account's email, after rate limits. Same answer for unknown accounts. */
export async function signInEmail(identifier: string, password: string, ip: string): Promise<CoreResult<{ email: string }>> {
  if (!identifier) return { ok: false, fieldErrors: { identifier: "Enter your email or phone number." } };
  if (!password) return { ok: false, fieldErrors: { password: "Enter your password." } };
  if (!(await allow(`signin:ip:${ip}`, 20, 600)) || !(await allow(`signin:id:${identifier.toLowerCase()}`, 8, 600))) {
    return { ok: false, error: "Too many attempts. Wait 10 minutes, or reset your password." };
  }
  if (identifier.includes("@")) return { ok: true, email: identifier };
  const phone = normalisePhone(identifier);
  if (!NG_PHONE.test(phone)) return { ok: false, fieldErrors: { identifier: "Enter an email, or an 11-digit phone number like 0803 555 0192." } };
  const { data: p } = await admin().from("profiles").select("id").eq("phone", phone).maybeSingle();
  const found = p ? (await admin().auth.admin.getUserById(p.id)).data.user?.email : null;
  if (!found) return { ok: false, error: "That email or password isn’t right. Check them and try again." };
  return { ok: true, email: found };
}

export const signUpSchema = z.object({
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

export type SignUpInput = z.infer<typeof signUpSchema>;

export function signUpFieldErrors(issues: z.core.$ZodIssue[]) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) fieldErrors[String(issue.path[0])] ??= issue.message;
  return fieldErrors;
}

/** Rate limit and the one-account-per-phone rule, before creating the user. */
export async function checkSignUp(input: SignUpInput, ip: string): Promise<CoreResult<object>> {
  if (!(await allow(`signup:ip:${ip}`, 5, 3600))) return { ok: false, error: "Too many new accounts from this connection. Try again in an hour." };
  const { data: taken } = await admin().from("profiles").select("id").eq("phone", input.phone).maybeSingle();
  if (taken) return { ok: false, fieldErrors: { phone: "This number is already on an account. Sign in instead." } };
  return { ok: true };
}

export function signUpError(code: string | undefined): CoreResult<never> {
  if (code === "user_already_exists") return { ok: false, fieldErrors: { email: "There’s already an account with this email. Sign in instead." } };
  if (code === "weak_password") return { ok: false, fieldErrors: { password: "Choose a stronger password." } };
  return { ok: false, error: "We couldn’t create your account. Please try again." };
}
