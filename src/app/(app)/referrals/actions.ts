"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { allow } from "@/lib/ratelimit";
import { resolveAccount } from "@/lib/providers/paystack";
import { getBanks, MIN_PAYOUT_KOBO } from "@/lib/referrals";
import { emails } from "@/lib/email";
import { formatNaira } from "@/lib/money";
import type { ActionState } from "@/app/(app)/actions";

const bankSchema = z.object({
  bank_code: z.string().trim().regex(/^[0-9A-Za-z]{2,12}$/, "Choose your bank."),
  account_number: z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, ""))
    .pipe(z.string().regex(/^[0-9]{10}$/, "Enter your 10-digit account number.")),
});

/** Save the account withdrawals go to, after Paystack confirms the name on it. */
export async function saveBankAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser("/referrals");
  const parsed = bankSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { fieldErrors };
  }
  if (!(await allow(`bank-resolve:${user.id}`, 8, 3600))) return { error: "You’ve checked several accounts already. Try again in an hour." };
  const { open } = await openPayout(user.id);
  if (open) return { error: "You have a withdrawal in progress. You can change your bank account once it’s paid." };

  let banks: { name: string; code: string }[] = [];
  try {
    banks = await getBanks();
  } catch {
    return { error: "We couldn’t reach Paystack to check the account. Try again in a minute." };
  }
  const bank = banks.find((b) => b.code === parsed.data.bank_code);
  if (!bank) return { fieldErrors: { bank_code: "Choose your bank from the list." } };
  const name = await resolveAccount(parsed.data.account_number, bank.code);
  if (!name) return { fieldErrors: { account_number: `We couldn’t find this account at ${bank.name}. Check the number and bank.` } };

  const { error } = await admin()
    .from("payout_accounts")
    .upsert({ user_id: user.id, bank_code: bank.code, bank_name: bank.name, account_number: parsed.data.account_number, account_name: name, updated_at: new Date().toISOString() });
  if (error) return { error: "We couldn’t save the account. Please try again." };
  revalidatePath("/referrals");
  return { ok: true, message: `Saved: ${name}, ${bank.name}.` };
}

async function openPayout(userId: string) {
  const { data } = await admin().from("payouts").select("id").eq("user_id", userId).eq("status", "requested").maybeSingle();
  return { open: Boolean(data) };
}

/** Ask to withdraw the whole available balance. An admin pays it and marks it paid. */
export async function requestPayoutAction(_: ActionState): Promise<ActionState> {
  const user = await requireUser("/referrals");
  if (!(await allow(`payout:${user.id}`, 5, 3600))) return { error: "Please wait a while before trying again." };
  const { data, error } = await admin().rpc("request_payout", { p_user: user.id, p_min: MIN_PAYOUT_KOBO });
  const row = (Array.isArray(data) ? data[0] : data) as { payout_id: string | null; amount_kobo: number; error: string | null } | null;
  if (error || !row) return { error: "We couldn’t request the withdrawal. Please try again." };
  if (row.error === "open_request") return { error: "You already have a withdrawal in progress." };
  if (row.error === "no_account") return { error: "Add the bank account to pay into first." };
  if (row.error === "below_minimum") {
    return { error: `You can withdraw once you have ${formatNaira(MIN_PAYOUT_KOBO)}. You have ${formatNaira(Math.max(0, Number(row.amount_kobo)))}.` };
  }
  const amount = Number(row.amount_kobo);
  await emails.adminAlert("Referral withdrawal requested", [
    `${user.profile.full_name || user.email} asked to withdraw ${formatNaira(amount)}.`,
    "Pay it from your bank, then mark it paid in admin under Referrals.",
  ]);
  revalidatePath("/referrals");
  return { ok: true, message: `Withdrawal of ${formatNaira(amount)} requested. We usually pay within 2 working days.` };
}
