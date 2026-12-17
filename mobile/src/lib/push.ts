import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";

/**
 * Phone notifications for codes and texts (Expo push service; https://docs.expo.dev/versions/latest/sdk/notifications/).
 * Order on Android 13+: create the channels first, then permission, then the token.
 */

// Shown while the app is open too: the code is the point, wherever the user is in the app.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export type PushState = "on" | "off" | "ask" | "unavailable";

let registered: string | null = null;

async function channels() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("codes", {
    name: "Codes and texts",
    description: "A code or text arrives on one of your numbers",
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
  });
  await Notifications.setNotificationChannelAsync("account", {
    name: "Refunds and renewals",
    description: "Money back in your wallet, numbers that need renewing",
    importance: AndroidImportance.DEFAULT,
  });
}

/** Where notifications stand, without asking. */
export async function pushState(): Promise<PushState> {
  const p = await Notifications.getPermissionsAsync();
  if (p.status === "granted") return "on";
  if (p.status === "undetermined" || p.canAskAgain) return "ask";
  return "off";
}

/**
 * Register this phone with our server. `ask` shows the system prompt (only from a button the user pressed);
 * without it we only register when permission was already given.
 */
export async function registerPush({ ask = false } = {}): Promise<PushState> {
  try {
    await channels();
    let p = await Notifications.getPermissionsAsync();
    if (p.status !== "granted" && ask && p.canAskAgain) p = await Notifications.requestPermissionsAsync();
    if (p.status !== "granted") return p.canAskAgain ? "ask" : "off";
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return "unavailable"; // set by `eas init`; see mobile/PLAN.md
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api("/push-token", { method: "POST", body: { token, platform: Platform.OS } });
    registered = token;
    return "on";
  } catch (e) {
    console.warn("[push] register failed", e);
    return "unavailable";
  }
}

/** Before signing out, so the next person on this phone doesn't get this account's codes. */
export async function unregisterPush() {
  if (!registered) return;
  const token = registered;
  registered = null;
  await api("/push-token", { method: "DELETE", body: { token } }).catch(() => {});
}

/** The token can change (reinstall, restore): send the new one. */
export function watchPushToken() {
  const sub = Notifications.addPushTokenListener(() => {
    registerPush().catch(() => {});
  });
  return () => sub.remove();
}

/** The screen a tapped notification points to, e.g. /otp/order/<id>. */
export function urlOf(response: Notifications.NotificationResponse | null | undefined) {
  const url = response?.notification.request.content.data?.url;
  return typeof url === "string" && url.startsWith("/") ? url : null;
}

export const useLastNotificationResponse = Notifications.useLastNotificationResponse;
export const clearLastResponse = () => Notifications.clearLastNotificationResponseAsync();
