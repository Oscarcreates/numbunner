import { signInEmail } from "@/lib/auth-core";
import { bodyOf, clientIpOf, mError, mJson, sessionOut, statelessClient } from "@/lib/mobile";

/** App sign-in: same checks and limits as the website. Returns a session for supabase.auth.setSession. */
export async function POST(req: Request) {
  const b = await bodyOf(req);
  const identifier = String(b?.identifier ?? "").trim().slice(0, 200);
  const password = String(b?.password ?? "").slice(0, 200);
  const checked = await signInEmail(identifier, password, clientIpOf(req));
  if (!checked.ok) return mError(checked.error ? 400 : 422, checked.error ?? "Check the highlighted fields.", checked.fieldErrors);
  const { data, error } = await statelessClient().auth.signInWithPassword({ email: checked.email, password });
  if (error || !data.session) {
    if (error?.code === "email_not_confirmed") return mError(403, "Confirm your email first. We’ve sent you a link; check your spam folder too.");
    return mError(400, "That email or password isn’t right. Check them and try again.");
  }
  return mJson({ session: sessionOut(data.session) });
}
