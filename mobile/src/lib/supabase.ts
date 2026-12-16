import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";
import { secureStorage } from "./secure-storage";

/** Sign-in only. Every read and purchase goes through our server (lib/api.ts), never straight to tables. */
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: secureStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/**
 * The current session, kept up to date by auth events (sign-in, refresh, sign-out).
 * Reading this instead of calling getSession() avoids waiting on the auth lock while a
 * sign-in is still finishing, which left the first screen after sign-in without data.
 */
let current: import("@supabase/supabase-js").Session | null = null;
supabase.auth.onAuthStateChange((_event, session) => {
  current = session;
});

/** A valid access token, refreshing it first if it's about to expire. */
export async function accessToken(): Promise<string | null> {
  if (!current) return null;
  if (current.expires_at && current.expires_at * 1000 < Date.now() + 30_000) {
    const { data } = await supabase.auth.refreshSession();
    current = data.session;
  }
  return current?.access_token ?? null;
}
