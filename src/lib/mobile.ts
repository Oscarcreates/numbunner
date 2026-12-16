import "server-only";
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { admin } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";

/**
 * The app's API (/api/m/*). The app sends `Authorization: Bearer <Supabase access token>`.
 * We check it with the Auth server on every request, then read through a client that carries the
 * same token, so RLS limits every read to the user's own rows, exactly as on the website.
 */

const NO_STORE = { "Cache-Control": "no-store" };

export const mJson = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: NO_STORE });
export const mError = (status: number, error: string, fields?: Record<string, string>) => NextResponse.json({ error, ...(fields ? { fields } : {}) }, { status, headers: NO_STORE });

/** A client with no session storage: for sign-in on the app's behalf, and for token-scoped reads. */
export function statelessClient(token?: string): SupabaseClient {
  const { supabaseUrl, supabaseAnonKey } = publicEnv;
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(token ? { global: { headers: { Authorization: `Bearer ${token}` } } } : {}),
  });
}

export type MobileUser = { id: string; email: string; db: SupabaseClient };

export async function mobileUser(req: Request): Promise<MobileUser | NextResponse> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || token.length > 4096) return mError(401, "Sign in again.");
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data.user) return mError(401, "Sign in again.");
  return { id: data.user.id, email: data.user.email ?? "", db: statelessClient(token) };
}

export function clientIpOf(req: Request) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

/** Body as JSON, or null when it isn't. */
export async function bodyOf(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = await req.json();
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Session fields the app hands to supabase.auth.setSession. */
export const sessionOut = (s: { access_token: string; refresh_token: string; expires_at?: number }) => ({
  access_token: s.access_token,
  refresh_token: s.refresh_token,
  expires_at: s.expires_at ?? null,
});

/** A Quick OTP order as the app sees it: no provider ids or costs. */
export function otpOut(
  o: {
    id: string; service: string; country: string; phone_e164: string | null; status: string; price_kobo: number;
    code: string | null; full_message: string | null; expires_at: string; created_at: string;
    received_at: string | null; reported_at: string | null; swaps: number;
  },
  names: { service: string; country: string },
) {
  return {
    id: o.id,
    service: o.service,
    service_name: names.service,
    country: o.country,
    country_name: names.country,
    phone: o.phone_e164,
    status: o.status,
    price_kobo: Number(o.price_kobo),
    code: o.code,
    message: o.full_message,
    expires_at: o.expires_at,
    created_at: o.created_at,
    received_at: o.received_at,
    reported_at: o.reported_at,
    swaps: o.swaps,
  };
}
