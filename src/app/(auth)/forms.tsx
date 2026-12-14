"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Checkbox, Field, Notice, SubmitButton } from "@/components/ui";
import {
  signIn,
  signUp,
  sendEmailCode,
  verifyEmailCode,
  sendPasswordReset,
  updatePassword,
  signInWithGoogle,
  type AuthState,
} from "@/app/auth/actions";
import s from "./auth.module.css";

function Heading({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="stack-2">
      <h1 className="t-h1">{title}</h1>
      <p className="c-secondary">{lead}</p>
    </div>
  );
}

type Params = { next: string; linkError: string | null };
const NO_PARAMS: Params = { next: "", linkError: null };

function useParams(): Params {
  const params = useSearchParams();
  return { next: params.get("next") ?? "", linkError: params.get("error") };
}

function GoogleButton({ next }: { next: string }) {
  return (
    <form action={signInWithGoogle}>
      <input type="hidden" name="next" value={next} />
      <Button type="submit" variant="secondary" full>
        Continue with Google
      </Button>
    </form>
  );
}

/** Reads ?next and ?error on the client. Render `SignInFormShell` as its Suspense fallback so the server HTML already has the form. */
export function SignInForm() {
  return <SignInFormView {...useParams()} />;
}

export function SignInFormShell() {
  return <SignInFormView {...NO_PARAMS} />;
}

function SignInFormView({ next, linkError }: Params) {
  const [state, action, pending] = useActionState<AuthState, FormData>(signIn, {});
  return (
    <div className={s.form}>
      <Heading title="Sign in to Numbunner" lead="Read your codes, renew your numbers and top up your wallet." />
      {linkError ? (
        <Notice tone="danger">
          {linkError === "google" ? "Google sign-in didn’t finish. Try again, or use your email." : "That link has expired or was already used. Sign in below."}
        </Notice>
      ) : null}
      <GoogleButton next={next} />
      <p className={s.divider}>or with your email</p>
      <form action={action} className={s.form} noValidate>
        <input type="hidden" name="next" value={next} />
        {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
        <Field
          id="identifier"
          name="identifier"
          label="Email or phone number"
          autoComplete="username"
          placeholder="name@example.com"
          defaultValue={state.fields?.identifier}
          error={state.fieldErrors?.identifier}
          required
        />
        <Field
          id="password"
          name="password"
          type="password"
          label="Password"
          autoComplete="current-password"
          error={state.fieldErrors?.password}
          required
        />
        <div className={s.between}>
          <Checkbox name="remember" label="Keep me signed in" defaultChecked />
          <Link href="/forgot-password" className="link">
            Forgot password?
          </Link>
        </div>
        <SubmitButton full pending={pending}>
          Sign in
        </SubmitButton>
      </form>
      <p className="row-2" style={{ gap: "var(--s-1)" }}>
        <span className="c-secondary">New to Numbunner?</span>
        <Link href="/sign-up" className="link">
          Create an account
        </Link>
      </p>
      <Link href={`/sign-in/code${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="link">
        Email me a sign-in code instead
      </Link>
    </div>
  );
}

/** Reads ?next and ?error on the client. Render `SignUpFormShell` as its Suspense fallback so the server HTML already has the form. */
export function SignUpForm() {
  return <SignUpFormView {...useParams()} />;
}

export function SignUpFormShell() {
  return <SignUpFormView {...NO_PARAMS} />;
}

function SignUpFormView({ next }: Params) {
  const [state, action, pending] = useActionState<AuthState, FormData>(signUp, {});
  if (state.sent) {
    return (
      <div className={s.form}>
        <Heading title="Check your email" lead={`We sent a link to ${state.email}. Open it on this device to finish creating your account.`} />
        <p className="c-secondary">It usually arrives within a minute. If not, check your spam folder.</p>
        <Link href="/sign-in" className="link">
          Back to sign in
        </Link>
      </div>
    );
  }
  const fe = state.fieldErrors ?? {};
  return (
    <div className={s.form}>
      <Heading title="Create your Numbunner account" lead="It takes a minute. You can buy your first number straight after." />
      <GoogleButton next={next} />
      <p className={s.divider}>or with your email</p>
      <form action={action} className={s.form} noValidate>
        {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
        <Field id="full_name" name="full_name" label="Full name" autoComplete="name" defaultValue={state.fields?.full_name} error={fe.full_name} required />
        <Field id="email" name="email" type="email" label="Email" autoComplete="email" placeholder="name@example.com" defaultValue={state.fields?.email} error={fe.email} required />
        <Field
          id="phone"
          name="phone"
          type="tel"
          inputMode="numeric"
          label="Phone number"
          autoComplete="tel-national"
          placeholder="0803 555 0192"
          mono
          defaultValue={state.fields?.phone}
          error={fe.phone}
          required
        />
        <Field
          id="new-password"
          name="password"
          type="password"
          label="Password"
          autoComplete="new-password"
          hint="At least 8 characters, including a number."
          error={fe.password}
          required
        />
        <div className="stack-1">
          <Checkbox
            name="terms"
            aria-invalid={fe.terms ? true : undefined}
            aria-describedby={fe.terms ? "terms-error" : undefined}
            label={
              <>
                I agree to the <Link className="link-inline" href="/help#terms">Terms of use</Link> and the{" "}
                <Link className="link-inline" href="/help#privacy">Privacy policy</Link>
              </>
            }
          />
          {fe.terms ? (
            <p id="terms-error" className="t-small c-danger">
              {fe.terms}
            </p>
          ) : null}
        </div>
        <SubmitButton full pending={pending}>
          Create account
        </SubmitButton>
      </form>
      <p className="row-2" style={{ gap: "var(--s-1)" }}>
        <span className="c-secondary">Already have an account?</span>
        <Link href="/sign-in" className="link">
          Sign in
        </Link>
      </p>
    </div>
  );
}

/** Reads ?next and ?error on the client. Render `EmailCodeFormShell` as its Suspense fallback so the server HTML already has the form. */
export function EmailCodeForm() {
  return <EmailCodeFormView {...useParams()} />;
}

export function EmailCodeFormShell() {
  return <EmailCodeFormView {...NO_PARAMS} />;
}

function EmailCodeFormView({ next }: Params) {
  const [sendState, send, sending] = useActionState<AuthState, FormData>(sendEmailCode, {});
  const [verifyState, verify, verifying] = useActionState<AuthState, FormData>(verifyEmailCode, {});
  const email = verifyState.email ?? sendState.email ?? "";
  const sent = sendState.sent || verifyState.sent;

  return (
    <div className={s.form}>
      <Heading title="Sign in with a code" lead="We’ll email you a 6-digit code. No password needed." />
      {!sent ? (
        <form action={send} className={s.form} noValidate>
          {sendState.error ? <Notice tone="danger">{sendState.error}</Notice> : null}
          <Field id="code-email" name="email" type="email" label="Email" autoComplete="email" placeholder="name@example.com" defaultValue={sendState.fields?.email} error={sendState.fieldErrors?.email} required />
          <SubmitButton full pending={sending}>
            Email me a code
          </SubmitButton>
        </form>
      ) : (
        <form action={verify} className={s.form} noValidate>
          <Notice tone="success">We sent a code to {email}. It works for 10 minutes.</Notice>
          {verifyState.error ? <Notice tone="danger">{verifyState.error}</Notice> : null}
          <input type="hidden" name="email" value={email} />
          <input type="hidden" name="next" value={next} />
          <Field id="token" name="token" label="Code" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" mono error={verifyState.fieldErrors?.token} required />
          <SubmitButton full pending={verifying}>
            Sign in
          </SubmitButton>
        </form>
      )}
      <Link href="/sign-in" className="link">
        Use your password instead
      </Link>
    </div>
  );
}

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(sendPasswordReset, {});
  return (
    <div className={s.form}>
      <Heading title="Reset your password" lead="Enter your email and we’ll send you a link to choose a new password." />
      {state.sent ? (
        <Notice tone="success">If {state.email} has an account, the link is on its way. It works for 1 hour.</Notice>
      ) : (
        <form action={action} className={s.form} noValidate>
          <Field id="reset-email" name="email" type="email" label="Email" autoComplete="email" placeholder="name@example.com" defaultValue={state.fields?.email} error={state.fieldErrors?.email} required />
          <SubmitButton full pending={pending}>
            Send reset link
          </SubmitButton>
        </form>
      )}
      <Link href="/sign-in" className="link">
        Back to sign in
      </Link>
    </div>
  );
}

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(updatePassword, {});
  return (
    <div className={s.form}>
      <Heading title="Choose a new password" lead="You’ll stay signed in on this device." />
      <form action={action} className={s.form} noValidate>
        {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
        <Field id="reset-password" name="password" type="password" label="New password" autoComplete="new-password" hint="At least 8 characters, including a number." error={state.fieldErrors?.password} required />
        <SubmitButton full pending={pending}>
          Save new password
        </SubmitButton>
      </form>
    </div>
  );
}
