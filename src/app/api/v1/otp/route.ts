import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, apiError, publicOrder } from "@/lib/api-auth";
import { allow } from "@/lib/ratelimit";
import { buyOtp } from "@/lib/otp-service";
import { admin } from "@/lib/supabase/admin";
import type { OtpOrder } from "@/lib/types";

const Body = z.object({ service: z.string().regex(/^[a-z0-9_-]{1,32}$/), country: z.string().regex(/^[A-Z]{2}$/) });

/** Buy a Quick OTP number, paid from the wallet. */
export async function POST(req: Request) {
  const auth = await apiUser(req);
  if (auth instanceof NextResponse) return auth;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError(400, "Send JSON like {\"service\":\"whatsapp\",\"country\":\"GB\"}.");
  if (!(await allow(`otp:buy:${auth.userId}`, 6, 60)) || !(await allow(`otp:buy:hour:${auth.userId}`, 40, 3600))) {
    return apiError(429, "Too many purchases. Wait a minute.");
  }
  const r = await buyOtp(auth.userId, parsed.data.service, parsed.data.country);
  if (!r.ok) return apiError(400, r.error);
  const { data } = await admin().from("otp_orders").select("*").eq("id", r.orderId).single();
  return NextResponse.json(publicOrder(data as unknown as OtpOrder), { status: 201 });
}
