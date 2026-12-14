import "server-only";
import { admin } from "@/lib/supabase/admin";

export class InsufficientFundsError extends Error {
  constructor() {
    super("Your wallet balance is too low for this.");
  }
}

export type ApplyType = "topup" | "charge" | "refund" | "adjustment";

/**
 * The only way to move money: calls the wallet_apply Postgres function, which
 * locks the wallet row, rejects a negative balance and is idempotent on reference.
 */
export async function walletApply(
  userId: string,
  amountKobo: number,
  type: ApplyType,
  reference: string,
  description: string,
  method?: string,
) {
  if (!Number.isSafeInteger(amountKobo)) throw new Error("Amount must be integer kobo");
  const { data, error } = await admin().rpc("wallet_apply", {
    p_user: userId,
    p_amount: amountKobo,
    p_type: type,
    p_reference: reference,
    p_description: description,
    p_method: method ?? null,
  });
  if (error) {
    if (error.message.includes("insufficient_funds")) throw new InsufficientFundsError();
    throw new Error(`wallet_apply failed: ${error.message}`);
  }
  const row = (Array.isArray(data) ? data[0] : data) as { balance_kobo: number; applied: boolean };
  return { balanceKobo: Number(row.balance_kobo), applied: row.applied };
}

export async function getBalance(userId: string) {
  const { data } = await admin().from("wallets").select("balance_kobo").eq("user_id", userId).maybeSingle();
  return Number(data?.balance_kobo ?? 0);
}
