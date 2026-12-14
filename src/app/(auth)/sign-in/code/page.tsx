import type { Metadata } from "next";
import { Suspense } from "react";
import { EmailCodeForm, EmailCodeFormShell } from "../../forms";

export const metadata: Metadata = { title: "Sign in with a code" };

export default function Page() {
  return (
    <Suspense fallback={<EmailCodeFormShell />}>
      <EmailCodeForm />
    </Suspense>
  );
}
