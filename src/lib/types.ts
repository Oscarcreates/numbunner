/** Row shapes for the tables in supabase/migrations. Money fields are kobo. */

export type Profile = { id: string; full_name: string; phone: string | null; country: string; created_at: string };

export type WalletTx = {
  id: string;
  user_id: string;
  type: "topup" | "charge" | "refund" | "adjustment";
  amount_kobo: number;
  reference: string;
  description: string;
  method: string | null;
  status: "pending" | "done" | "failed";
  created_at: string;
};

export type OtpStatus = "waiting" | "received" | "cancelled" | "refunded" | "expired";
export type OtpOrder = {
  id: string;
  user_id: string;
  provider: "textverified" | "5sim";
  provider_order_id: string | null;
  service: string;
  country: string;
  phone_e164: string | null;
  status: OtpStatus;
  price_kobo: number;
  cost_usd: number | null;
  code: string | null;
  full_message: string | null;
  received_at: string | null;
  expires_at: string;
  swaps: number;
  reported_at: string | null;
  last_polled_at: string | null;
  created_at: string;
};

export type PriceRow = {
  id: number;
  provider: "textverified" | "5sim";
  service: string;
  provider_service: string;
  country: string;
  provider_country: string;
  cost_usd: number;
  price_kobo: number;
  stock: number;
  active: boolean;
  auto_price: boolean;
};

export type MonthlyPlan = {
  country: string;
  country_name: string;
  plan: "sms" | "sms_calls";
  price_kobo: number;
  stock: number;
  active: boolean;
  sort: number;
  cost_usd: number | null;
  auto_price: boolean;
};

export type NumberRow = {
  id: string;
  user_id: string;
  provider_number_id: string | null;
  phone_e164: string;
  country: string;
  plan: "sms" | "sms_calls";
  status: "active" | "grace" | "released";
  renews_at: string;
  grace_until: string | null;
  auto_renew: boolean;
  forward_to: string | null;
  browser_answer: boolean;
  voicemail: boolean;
  created_at: string;
};

export type MessageRow = {
  id: string;
  number_id: string;
  from: string;
  body: string;
  extracted_code: string | null;
  received_at: string;
  /** Outbound texts (Canadian numbers). Missing on rows from before outbound texting. */
  direction?: "inbound" | "outbound";
  to?: string | null;
  status?: "sending" | "sent" | "delivered" | "failed" | null;
  parts?: number | null;
  price_kobo?: number | null;
  error?: string | null;
};

export type CallRow = {
  id: string;
  number_id: string;
  direction: "inbound" | "outbound";
  from: string;
  to: string;
  started_at: string;
  duration_s: number;
  result: "answered" | "missed" | "voicemail" | "outgoing" | "ringing";
  recording_path: string | null;
  transcript: string | null;
};

export type ApiKeyRow = { id: string; last4: string; created_at: string; last_used_at: string | null; revoked_at: string | null };

export type PaymentRow = {
  reference: string;
  user_id: string;
  amount_kobo: number;
  purpose: "topup" | "number" | "otp";
  payload: Record<string, unknown>;
  status: "pending" | "success" | "failed" | "fulfilled";
  created_at: string;
};
