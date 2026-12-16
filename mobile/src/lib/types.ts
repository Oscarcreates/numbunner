export type Me = {
  user: { id: string; email: string; full_name: string; phone: string | null; referral_code: string | null };
  balance_kobo: number;
  numbers: { id: string; phone: string; country: string; plan: "sms" | "sms_calls"; status: "active" | "grace" | "released"; renews_at: string; auto_renew: boolean }[];
  otp: { id: string; service: string; service_name: string; country: string; phone: string | null; status: string; code: string | null; price_kobo: number; expires_at: string; created_at: string }[];
};

export type OtpStatus = "waiting" | "received" | "refunded" | "cancelled" | "expired";

export type OtpOrder = {
  id: string;
  service: string;
  service_name: string;
  country: string;
  country_name: string;
  phone: string | null;
  status: OtpStatus;
  price_kobo: number;
  code: string | null;
  message: string | null;
  expires_at: string;
  created_at: string;
  received_at: string | null;
  reported_at: string | null;
  swaps: number;
};

export type OtpApp = { slug: string; name: string; also: string; from_kobo: number; countries: number };
export type OtpCountry = { country: string; name: string; price_kobo: number; stock: number };
