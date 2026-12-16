import { mobileUser, mJson } from "@/lib/mobile";
import { serviceName } from "@/lib/catalog";
import type { NumberRow, OtpOrder } from "@/lib/types";

/** Everything the home screen needs in one request: name, balance, numbers, recent Quick OTPs. */
export async function GET(req: Request) {
  const u = await mobileUser(req);
  if (u instanceof Response) return u;
  const [profile, wallet, numbers, orders] = await Promise.all([
    u.db.from("profiles").select("full_name, phone, referral_code").eq("id", u.id).maybeSingle(),
    u.db.from("wallets").select("balance_kobo").maybeSingle(),
    u.db.from("numbers").select("*").neq("status", "released").order("created_at"),
    u.db.from("otp_orders").select("*").order("created_at", { ascending: false }).limit(5),
  ]);
  return mJson({
    user: { id: u.id, email: u.email, full_name: profile.data?.full_name ?? "", phone: profile.data?.phone ?? null, referral_code: profile.data?.referral_code ?? null },
    balance_kobo: Number(wallet.data?.balance_kobo ?? 0),
    numbers: ((numbers.data ?? []) as NumberRow[]).map((n) => ({
      id: n.id,
      phone: n.phone_e164,
      country: n.country,
      plan: n.plan,
      status: n.status,
      renews_at: n.renews_at,
      auto_renew: n.auto_renew,
    })),
    otp: ((orders.data ?? []) as OtpOrder[]).map((o) => ({
      id: o.id,
      service: o.service,
      service_name: serviceName(o.service),
      country: o.country,
      phone: o.phone_e164,
      status: o.status,
      code: o.code,
      price_kobo: Number(o.price_kobo),
      expires_at: o.expires_at,
      created_at: o.created_at,
    })),
  });
}
