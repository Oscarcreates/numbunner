import "server-only";
import { admin } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { logProvider } from "@/lib/log";

/**
 * Phone notifications through the Expo push service (https://docs.expo.dev/push-notifications/sending-notifications/).
 * POST https://exp.host/--/api/v2/push/send, up to 100 messages per request; each gets a ticket back.
 * A notification is a courtesy: it never throws, so a push failure can't break a purchase, refund or webhook.
 */

const SEND_URL = "https://exp.host/--/api/v2/push/send";

export type Push = {
  title: string;
  body: string;
  /** Where a tap takes the user in the app, e.g. /otp/order/<id>. */
  url: string;
  /** Android channel, created by the app: "codes" for codes and texts, "account" for money and renewals. */
  channel?: "codes" | "account";
};

type Ticket = { status: "ok" | "error"; id?: string; message?: string; details?: { error?: string } };

export async function pushToUser(userId: string, p: Push) {
  try {
    const db = admin();
    const { data: rows, error } = await db.from("push_tokens").select("token").eq("user_id", userId).limit(20);
    if (error || !rows?.length) return; // no phone app, or the push_tokens migration hasn't run yet
    const tokens = rows.map((r) => r.token as string);

    const messages = tokens.map((to) => ({
      to,
      title: p.title.slice(0, 120),
      body: p.body.slice(0, 600), // the whole payload must stay under 4 KiB
      data: { url: p.url },
      sound: "default",
      priority: "high",
      channelId: p.channel ?? "codes",
      ttl: p.channel === "account" ? 86_400 : 1_200, // a code is useless after 20 minutes
    }));

    const token = env().EXPO_ACCESS_TOKEN;
    const res = await fetch(SEND_URL, {
      method: "POST",
      headers: {
        accept: "application/json",
        "accept-encoding": "gzip, deflate",
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(6000),
    });
    const json = (await res.json().catch(() => ({}))) as { data?: Ticket[] | Ticket; errors?: { code: string; message: string }[] };
    const tickets = Array.isArray(json.data) ? json.data : json.data ? [json.data] : [];

    // Log what Expo said (never the device tokens or the message text, which can hold a code).
    await logProvider("expo", "push-send", userId, res.status, {
      devices: tokens.length,
      tickets: tickets.map((t) => ({ status: t.status, id: t.id, error: t.details?.error, message: t.message })),
      errors: json.errors,
    });

    // The device uninstalled the app or turned notifications off: stop sending to it until it registers again.
    const gone = tickets.flatMap((t, i) => (t.status === "error" && t.details?.error === "DeviceNotRegistered" ? [tokens[i]] : []));
    if (gone.length) await db.from("push_tokens").delete().in("token", gone);
  } catch (e) {
    console.error("[push]", e);
  }
}
