import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm, SignInFormShell } from "../forms";

export const metadata: Metadata = { title: "Sign in" };

export default function Page() {
  return (
    <Suspense fallback={<SignInFormShell />}>
      <SignInForm />
    </Suspense>
  );
}
