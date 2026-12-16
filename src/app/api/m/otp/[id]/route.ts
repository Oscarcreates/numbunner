import { z } from "zod";
import { mobileUser, mJson, mError, otpOut } from "@/lib/mobile";
import { syncOtp } from "@/lib/otp-service";
import { getSettings } from "@/lib/settings";
import { countryName, serviceName } from "@/lib/catalog";
import type { OtpOrder } from "@/lib/types";

/** The app polls this every 5 seconds while waiting. The server checks the provider at most every 5 seconds. */
export async function GET(req: Request, ctx: RouteContext<"/api/m/otp/[id]">) {
  const u = await mobileUser(req);
  if (u instanceof Response) return u;
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success) return mError(404, "Order not found.");
  const { data } = await u.db.from("otp_orders").select("*").eq("id", id.data).maybeSingle(); // RLS: owner only
  if (!data) return mError(404, "Order not found.");
  const order = data as unknown as OtpOrder;
  const [fresh, settings] = await Promise.all([order.status === "waiting" ? syncOtp(order) : order, getSettings()]);
  return mJson({
    order: otpOut(fresh, { service: serviceName(fresh.service), country: countryName(fresh.country) }),
    window_minutes: settings.otp_window_minutes,
    server_time: new Date().toISOString(),
  });
}
