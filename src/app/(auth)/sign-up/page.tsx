import type { Metadata } from "next";
import { Suspense } from "react";
import { SignUpForm, SignUpFormShell } from "../forms";

export const metadata: Metadata = { title: "Create account" };

export default function Page() {
  return (
    <Suspense fallback={<SignUpFormShell />}>
      <SignUpForm />
    </Suspense>
  );
}
