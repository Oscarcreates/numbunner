"use client";

import { useSearchParams } from "next/navigation";
import { Notice } from "@/components/ui";

/** One-line result of the last admin action (?msg=…, ?err=…). */
export function Flash() {
  const params = useSearchParams();
  const msg = params.get("msg");
  const err = params.get("err");
  if (err) return <Notice tone="danger">{err}</Notice>;
  if (msg) return <Notice tone="success">{msg}</Notice>;
  return null;
}
