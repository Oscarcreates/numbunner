export type Me = {
  user: { id: string; email: string; full_name: string; phone: string | null; referral_code: string | null };
  balance_kobo: number;
  numbers: { id: string; phone: string; country: string; plan: "sms" | "sms_calls"; status: "active" | "grace" | "released"; renews_at: string; auto_renew: boolean }[];
  otp: { id: string; service: string; service_name: string; country: string; phone: string | null; status: string; code: string | null; price_kobo: number; expires_at: string; created_at: string }[];
};
