"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import {
  updateProfileAction,
  updatePrefAction,
  signOutOthersAction,
  createApiKeyAction,
  deleteAccountAction,
  type ActionState,
} from "@/app/(app)/actions";
import { Button, CopyText, Field, Notice, SubmitButton, Switch } from "@/components/ui";
import s from "./settings.module.css";

export function ProfileForm({ fullName, email, phone, country }: { fullName: string; email: string; phone: string; country: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(updateProfileAction, {});
  const form = useRef<HTMLFormElement>(null);
  const fe = state.fieldErrors ?? {};
  return (
    <form ref={form} action={action} className="stack-5" noValidate>
      <div className={s.fields}>
        <Field id="full_name" name="full_name" label="Full name" autoComplete="name" defaultValue={fullName} error={fe.full_name} />
        <Field id="email" label="Email" type="email" defaultValue={email} disabled hint="Contact support to change your email." />
        <Field id="phone" name="phone" type="tel" label="Phone number" mono inputMode="numeric" placeholder="0803 555 0192" defaultValue={phone} error={fe.phone} />
        <Field id="country" name="country" label="Country" autoComplete="country-name" defaultValue={country} error={fe.country} />
      </div>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      <div className="row-3">
        <SubmitButton pending={pending}>Save changes</SubmitButton>
        <Button variant="ghost" type="reset">Discard changes</Button>
        <span role="status" className="t-small c-success">{state.ok ? state.message : ""}</span>
      </div>
    </form>
  );
}

export function SignOutOthers() {
  const [state, action, pending] = useActionState<ActionState>(signOutOthersAction, {});
  return (
    <form action={action} className="stack-1" style={{ alignItems: "flex-end" }}>
      <Button type="submit" loading={pending}>Sign out other devices</Button>
      <span role="status" className={`t-small ${state.error ? "c-danger" : "c-success"}`}>{state.error ?? state.message ?? ""}</span>
    </form>
  );
}

export function PrefSwitch({ name, label, description, checked }: { name: string; label: string; description: string; checked: boolean }) {
  const form = useRef<HTMLFormElement>(null);
  const value = useRef<HTMLInputElement>(null);
  return (
    <form ref={form} action={updatePrefAction}>
      <input type="hidden" name="key" value={name} />
      <input ref={value} type="hidden" name="value" defaultValue={checked ? "on" : "off"} />
      <Switch
        label={label}
        description={description}
        defaultChecked={checked}
        onChange={(e) => {
          if (value.current) value.current.value = e.target.checked ? "on" : "off";
          form.current?.requestSubmit();
        }}
      />
    </form>
  );
}

export function ApiKeyPanel({ last4, created, lastUsed }: { last4: string | null; created: string | null; lastUsed: string | null }) {
  const [state, action, pending] = useActionState<ActionState>(createApiKeyAction, {});
  return (
    <div className="stack-4">
      {state.secret ? (
        <div className="stack-3">
          <Notice tone="warning">Copy your new key now. For your security we only show it once. Your old key has stopped working.</Notice>
          <p className={s.secret}>{state.secret}</p>
          <CopyText value={state.secret}>Copy key</CopyText>
        </div>
      ) : (
        <div className={s.row}>
          <div className={s.rowText}>
            <p className="t-small t-semibold">Live API key</p>
            <p className="t-mono">{last4 ? `nm_live_••••••••••••${last4}` : "No key yet"}</p>
            {created ? <p className="t-small c-secondary">Created {created}. {lastUsed ? `Last used ${lastUsed}.` : "Not used yet."}</p> : null}
          </div>
          <form action={action}>
            <Button type="submit" variant="ghost" loading={pending}>{last4 ? "Create a new key" : "Create a key"}</Button>
          </form>
        </div>
      )}
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      <Link href="/help#api" className="link">Read the API guide</Link>
    </div>
  );
}

export function DeleteAccount() {
  const [state, action, pending] = useActionState<ActionState, FormData>(deleteAccountAction, {});
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <div>
        <Button aria-expanded={false} aria-controls="delete-form" onClick={() => setOpen(true)}>
          Delete my account
        </Button>
      </div>
    );
  }
  return (
    <form id="delete-form" action={action} className="stack-3" style={{ maxWidth: "26rem" }}>
      <Field id="confirm" name="confirm" label="Type DELETE to confirm" autoComplete="off" autoFocus error={state.fieldErrors?.confirm} />
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      <div className="row-3">
        <SubmitButton variant="secondary" pending={pending}>Delete my account for good</SubmitButton>
        <Button variant="ghost" onClick={() => setOpen(false)}>Keep my account</Button>
      </div>
    </form>
  );
}
