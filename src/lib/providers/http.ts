import "server-only";
import { logProvider } from "@/lib/log";

export class ProviderError extends Error {
  constructor(
    public provider: string,
    public status: number,
    message: string,
    public body?: unknown,
  ) {
    super(message);
  }
}

/** fetch + JSON with a timeout, logging every response (minus secrets). */
export async function call<T>(
  provider: string,
  action: string,
  url: string,
  init: RequestInit & { ref?: string; timeoutMs?: number; raw?: boolean; /** log failures only (routine price/stock checks) */ quiet?: boolean } = {},
): Promise<{ status: number; data: T; headers: Headers }> {
  const { ref = null, timeoutMs = 15000, raw, quiet, ...rest } = init;
  const res = await fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  const text = await res.text();
  let data: unknown = text;
  if (!raw) {
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
  }
  if (!quiet || !res.ok) await logProvider(provider, action, ref, res.status, typeof data === "string" ? { text: data.slice(0, 2000) } : data);
  if (!res.ok) {
    throw new ProviderError(provider, res.status, `${provider} ${action} failed with ${res.status}`, data);
  }
  return { status: res.status, data: data as T, headers: res.headers };
}
