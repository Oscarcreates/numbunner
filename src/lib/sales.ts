import "server-only";
import { reverseReferral } from "@/lib/referrals";
import { admin } from "@/lib/supabase/admin";

export type SaleKind = "otp" | "number" | "renewal" | "call";

export const SALE_KIND_LABEL: Record<SaleKind, string> = {
  otp: "Quick OTP",
  number: "New numbers",
  renewal: "Renewals",
  call: "Calls",
};

/**
 * Record something sold, with its cost, for profit reporting. The reference is the
 * same as the wallet charge, so recording twice is a no-op. Never throws: a failed
 * report must not undo a sale the customer already has.
 */
export async function recordSale(sale: {
  reference: string;
  userId: string;
  kind: SaleKind;
  description: string;
  revenueKobo: number;
  costKobo: number | null;
}) {
  try {
    const { error } = await admin()
      .from("sales")
      .upsert(
        {
          reference: sale.reference,
          user_id: sale.userId,
          kind: sale.kind,
          description: sale.description,
          revenue_kobo: sale.revenueKobo,
          cost_kobo: sale.costKobo,
        },
        { onConflict: "reference", ignoreDuplicates: true },
      );
    if (error) console.error("[sales] record failed", sale.reference, error.message);
  } catch (e) {
    console.error("[sales] record failed", sale.reference, e);
  }
}

/** Take a refunded sale out of revenue and profit, and take back any referral reward it earned. */
export async function refundSale(reference: string) {
  await reverseReferral(reference);
  try {
    await admin().from("sales").update({ refunded_at: new Date().toISOString() }).eq("reference", reference).is("refunded_at", null);
  } catch (e) {
    console.error("[sales] refund mark failed", reference, e);
  }
}
