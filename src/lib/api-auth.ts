import "server-only";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { admin } from "@/lib/supabase/admin";
import { allow } from "@/lib/ratelimit";

export const apiError = (status: number, error: string) =>
  NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** `Authorization: Bearer nm_live_…`. We only ever store the SHA-256 of the key. */
export async function apiUser(req: Request): Promise<{ userId: string } | NextResponse> {
  const header = req.headers.get("authorization") ?? "";
  const key = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!/^nm_live_[A-Za-z0-9_-]{20,64}$/.test(key)) return apiError(401, "Missing or malformed API key.");
  const hashed = crypto.createHash("sha256").update(key).digest("hex");
  const db = admin();
  const { data } = await db
    .from("api_keys")
    .select("id, user_id")
    .eq("hashed_key", hashed)
    .is("revoked_at", null)
    .maybeSingle<{ id: string; user_id: string }>();
  if (!data) return apiError(401, "This API key isn’t valid. Create a new one in Settings.");
  if (!(await allow(`api:${data.id}`, 60, 60))) return apiError(429, "Rate limit: 60 requests a minute.");
  await db.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  return { userId: data.user_id };
}

/** Public shape of an order: no provider names or costs. */
export function publicOrder(o: {
  id: string; service: string; country: string; phone_e164: string | null; status: string;
  price_kobo: number; code: string | null; full_message: string | null; expires_at: string; created_at: string;
}) {
  return {
    id: o.id,
    service: o.service,
    country: o.country,
    phone: o.phone_e164,
    status: o.status,
    price_kobo: Number(o.price_kobo),
    code: o.code,
    message: o.full_message,
    expires_at: o.expires_at,
    created_at: o.created_at,
  };
}
