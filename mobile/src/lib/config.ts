/** Public values only. Keys that must stay secret never reach the app. */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? "";
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://www.numbunner.online").replace(/\/$/, "");
