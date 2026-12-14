"use client";

import { useFormStatus } from "react-dom";
import type { ComponentProps } from "react";
import { Button } from "./Button";

/** Submit button that shows "Working…" and blocks double submits while its form is pending. */
export function SubmitButton(props: Omit<ComponentProps<typeof Button>, "type" | "loading"> & { pending?: boolean }) {
  const { pending } = useFormStatus();
  const { pending: external, ...rest } = props;
  return <Button type="submit" variant="primary" loading={pending || external} {...rest} />;
}
