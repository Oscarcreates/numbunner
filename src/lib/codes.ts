/**
 * Pull a one-time code out of an SMS. Handles "482-913", "482 913", "G-771204"
 * and plain digit runs. Returns 4–8 digits, or null.
 */
export function extractCode(message: string): string | null {
  if (!message) return null;
  // Split codes like 482-913 / 482 913 first, so they're not read as two short numbers.
  const split = message.match(/(?<!\d)(\d{3,4})[-\s](\d{3,4})(?!\d)/);
  if (split) {
    const joined = split[1] + split[2];
    if (joined.length >= 4 && joined.length <= 8) return joined;
  }
  const runs = message.match(/(?<!\d)\d{4,8}(?!\d)/g);
  if (!runs) return null;
  // Prefer a 6-digit code, then the first run.
  return runs.find((r) => r.length === 6) ?? runs[0];
}
