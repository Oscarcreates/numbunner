import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CallRow, MessageRow, NumberRow, OtpOrder, WalletTx } from "@/lib/types";

/** Reads as the signed-in user: RLS limits every query to their own rows. */

export async function myNumbers() {
  const supabase = await createClient();
  const { data } = await supabase.from("numbers").select("*").neq("status", "released").order("created_at");
  return (data ?? []) as NumberRow[];
}

export async function myNumber(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("numbers").select("*").eq("id", id).maybeSingle();
  return data as NumberRow | null;
}

export async function myBalance() {
  const supabase = await createClient();
  const { data } = await supabase.from("wallets").select("balance_kobo").maybeSingle();
  return Number(data?.balance_kobo ?? 0);
}

export async function messagesFor(numberId: string, limit = 50) {
  const supabase = await createClient();
  const { data } = await supabase.from("messages").select("*").eq("number_id", numberId).order("received_at", { ascending: false }).limit(limit);
  return (data ?? []) as MessageRow[];
}

export async function callsFor(numberId: string, limit = 50) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("calls")
    .select("*")
    .eq("number_id", numberId)
    .is("deleted_at", null)
    .order("started_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as CallRow[];
}

export async function countFor(table: "messages" | "calls", numberId: string) {
  const supabase = await createClient();
  let q = supabase.from(table).select("id", { count: "exact", head: true }).eq("number_id", numberId);
  if (table === "calls") q = q.is("deleted_at", null);
  const { count } = await q;
  return count ?? 0;
}

export async function codesLast30Days(numberIds: string[]) {
  if (!numberIds.length) return 0;
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const { count } = await supabase
    .from("messages")
    .select("id", { count: "exact", head: true })
    .in("number_id", numberIds)
    .not("extracted_code", "is", null)
    .gte("received_at", since);
  return count ?? 0;
}

export async function myTransactions(limit = 100) {
  const supabase = await createClient();
  const { data } = await supabase.from("wallet_transactions").select("*").order("created_at", { ascending: false }).limit(limit);
  return (data ?? []) as WalletTx[];
}

export async function myOtpOrders(limit = 5) {
  const supabase = await createClient();
  const { data } = await supabase.from("otp_orders").select("*").order("created_at", { ascending: false }).limit(limit);
  return (data ?? []) as OtpOrder[];
}

export async function myOtpOrder(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("otp_orders").select("*").eq("id", id).maybeSingle();
  return data as OtpOrder | null;
}
