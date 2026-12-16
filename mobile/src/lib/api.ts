import { API_URL } from "./config";
import { accessToken } from "./supabase";

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) {
    super(message);
  }
}

/** Our server's mobile API. Sends the signed-in user's access token; the server checks it every time. */
export async function api<T>(path: string, init: { method?: "GET" | "POST" | "DELETE"; body?: unknown } = {}): Promise<T> {
  const token = await accessToken();
  if (!token) throw new ApiError(401, "Sign in again.");
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/m${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "No connection. Check your internet and try again.");
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string> };
  if (!res.ok) throw new ApiError(res.status, json.error ?? "Something went wrong on our side. Try again in a minute.", json.fields);
  return json as T;
}

/** Sign-in and sign-up: no token yet. */
export async function publicApi<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/m${path}`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "No connection. Check your internet and try again.");
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string> };
  if (!res.ok) throw new ApiError(res.status, json.error ?? "Something went wrong on our side. Try again in a minute.", json.fields);
  return json as T;
}
