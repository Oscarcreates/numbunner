import "server-only";
import { cacheLife } from "next/cache";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { emailForUser, emails } from "@/lib/email";
import { listBanks } from "@/lib/providers/paystack";

/** Paid to the referrer when someone they referred buys their first monthly number. */
export const REFERRAL_REWARD_KOBO = 50_000;
/** Smallest withdrawal, so each bank transfer is worth making. */
export const MIN_PAYOUT_KOBO = 100_000;
/** How long a referral link is remembered in the browser before sign-up. */
export const REF_COOKIE = "nb_ref";
export const REF_COOKIE_DAYS = 30;

export const REF_CODE = /^[a-z2-9]{7}$/;

/**
 * After a monthly number purchase succeeds: reward whoever referred this user, once per person.
 * Never throws: a reward problem must not undo a purchase.
 */
export async function awardReferral(referredId: string, saleReference: string) {
  try {
    const { data: referrer, error } = await admin().rpc("referral_award", {
      p_referred: referredId,
      p_amount: REFERRAL_REWARD_KOBO,
      p_reference: saleReference,
    });
    if (error) {
      console.error("[referrals] award failed", saleReference, error.message);
      return;
    }
    if (typeof referrer === "string") {
      const to = await emailForUser(referrer);
      if (to) await emails.referralEarned(to, REFERRAL_REWARD_KOBO);
    }
  } catch (e) {
    console.error("[referrals] award failed", saleReference, e);
  }
}

/** A refunded purchase takes its reward back. */
export async function reverseReferral(saleReference: string) {
  try {
    await admin().rpc("referral_reverse", { p_reference: saleReference });
  } catch (e) {
    console.error("[referrals] reverse failed", saleReference, e);
  }
}

export type MyReferral = { name: string; joined_at: string; reward_status: "earned" | "reversed" | null; reward_kobo: number | null; rewarded_at: string | null };
export type Payout = {
  id: string;
  amount_kobo: number;
  bank_name: string;
  account_number: string;
  account_name: string;
  status: "requested" | "paid" | "rejected";
  admin_note: string | null;
  created_at: string;
  decided_at: string | null;
};
export type PayoutAccount = { bank_code: string; bank_name: string; account_number: string; account_name: string };

/** Everything the referral page needs for the signed-in user. Reads go through RLS. */
export async function myReferralData(userId: string) {
  const supabase = await createClient();
  const [{ data: profile }, { data: friends }, { data: rewards }, { data: payouts }, { data: account }] = await Promise.all([
    supabase.from("profiles").select("referral_code").eq("id", userId).single(),
    supabase.rpc("my_referrals"),
    supabase.from("referral_rewards").select("amount_kobo, status").eq("referrer_id", userId),
    supabase.from("payouts").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
    supabase.from("payout_accounts").select("bank_code, bank_name, account_number, account_name").eq("user_id", userId).maybeSingle(),
  ]);
  const earned = (rewards ?? []).filter((r) => r.status === "earned").reduce((n, r) => n + Number(r.amount_kobo), 0);
  const list = ((payouts ?? []) as Payout[]).map((p) => ({ ...p, amount_kobo: Number(p.amount_kobo) }));
  const committed = list.filter((p) => p.status !== "rejected").reduce((n, p) => n + p.amount_kobo, 0);
  const paid = list.filter((p) => p.status === "paid").reduce((n, p) => n + p.amount_kobo, 0);
  const people = ((Array.isArray(friends) ? friends : []) as MyReferral[]).map((f) => ({ ...f, reward_kobo: f.reward_kobo === null ? null : Number(f.reward_kobo) }));
  return {
    code: (profile?.referral_code as string | null) ?? null,
    friends: people,
    earnedKobo: earned,
    paidKobo: paid,
    availableKobo: earned - committed,
    pending: list.find((p) => p.status === "requested") ?? null,
    payouts: list,
    account: (account as PayoutAccount | null) ?? null,
  };
}

/** Paystack's bank list changes rarely; fetch it once a day. Throws (and caches nothing) if Paystack is down. */
export async function getBanks(): Promise<{ name: string; code: string }[]> {
  "use cache";
  cacheLife("days");
  return listBanks();
}
