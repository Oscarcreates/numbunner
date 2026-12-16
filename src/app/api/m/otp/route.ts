import { z } from "zod";
import { mobileUser, mJson, mError, bodyOf, otpOut } from "@/lib/mobile";
import { allow } from "@/lib/ratelimit";
import { buyOtp } from "@/lib/otp-service";
import { admin } from "@/lib/supabase/admin";
import { countryName, serviceName } from "@/lib/catalog";
import type { OtpOrder } from "@/lib/types";

const Body = z.object({ service: z.string().regex(/^[a-z0-9_-]{1,40}$/), country: z.string().regex(/^[A-Z]{2}$/) });

const out = (o: OtpOrder) => otpOut(o, { service: serviceName(o.service), country: countryName(o.country) });

/** The signed-in user's recent Quick OTP orders (RLS keeps it to their own). */
export async function GET(req: Request) {
  const u = await mobileUser(req);
  if (u instanceof Response) return u;
  const { data } = await u.db.from("otp_orders").select("*").order("created_at", { ascending: false }).limit(30);
  return mJson({ orders: ((data ?? []) as OtpOrder[]).map(out) });
}

/** Buy a Quick OTP number, paid from the wallet. Same checks and limits as the website. */
export async function POST(req: Request) {
  const u = await mobileUser(req);
  if (u instanceof Response) return u;
  const parsed = Body.safeParse(await bodyOf(req));
  if (!parsed.success) return mError(400, "Pick an app and a country first.");
  if (!(await allow(`otp:buy:${u.id}`, 6, 60)) || !(await allow(`otp:buy:hour:${u.id}`, 40, 3600))) {
    return mError(429, "You’re buying numbers very quickly. Wait a minute and try again.");
  }
  const r = await buyOtp(u.id, parsed.data.service, parsed.data.country);
  if (!r.ok) return mError(400, r.error);
  const { data } = await admin().from("otp_orders").select("*").eq("id", r.orderId).single();
  return mJson({ order: out(data as unknown as OtpOrder) }, 201);
}
