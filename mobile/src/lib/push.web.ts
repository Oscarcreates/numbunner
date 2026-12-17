// The web preview has no push service: the same functions, doing nothing.
export type PushState = "on" | "off" | "ask" | "unavailable";
export async function pushState(): Promise<PushState> {
  return "unavailable";
}
export async function registerPush(_opts?: { ask?: boolean }): Promise<PushState> {
  return "unavailable";
}
export async function unregisterPush() {}
export function watchPushToken() {
  return () => {};
}
export function urlOf(_r: unknown): string | null {
  return null;
}
export function useLastNotificationResponse(): null {
  return null;
}
export async function clearLastResponse() {}
