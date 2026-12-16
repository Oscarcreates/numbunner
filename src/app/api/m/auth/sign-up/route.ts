import { checkSignUp, signUpError, signUpFieldErrors, signUpSchema } from "@/lib/auth-core";
import { emails } from "@/lib/email";
import { REF_CODE } from "@/lib/referrals";
import { bodyOf, clientIpOf, mError, mJson, sessionOut, statelessClient } from "@/lib/mobile";

/** App sign-up: same rules as the website. `ref` is a referral code the person typed or opened. */
export async function POST(req: Request) {
  const b = (await bodyOf(req)) ?? {};
  const raw = Object.fromEntries(["full_name", "email", "phone", "password", "terms"].map((k) => [k, String(b[k] ?? "").slice(0, 200)]));
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) return mError(422, "Check the highlighted fields.", signUpFieldErrors(parsed.error.issues));
  const allowed = await checkSignUp(parsed.data, clientIpOf(req));
  if (!allowed.ok) return mError(allowed.error ? 429 : 422, allowed.error ?? "Check the highlighted fields.", allowed.fieldErrors);

  const rawRef = String(b.ref ?? "").trim().toLowerCase();
  const ref = REF_CODE.test(rawRef) ? rawRef : null;
  const { data, error } = await statelessClient().auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.full_name, phone: parsed.data.phone, ...(ref ? { ref } : {}) },
      emailRedirectTo: `${process.env.APP_URL ?? "http://localhost:3000"}/auth/confirm?next=/dashboard`,
    },
  });
  if (error) {
    const e = signUpError(error.code);
    return mError(422, e.ok ? "Check the highlighted fields." : (e.error ?? "Check the highlighted fields."), e.ok ? undefined : e.fieldErrors);
  }
  await emails.welcome(parsed.data.email, parsed.data.full_name.split(" ")[0]);
  // With email confirmation on there's no session yet: the app asks them to confirm, then sign in.
  return mJson(data.session ? { session: sessionOut(data.session) } : { confirm: parsed.data.email });
}
