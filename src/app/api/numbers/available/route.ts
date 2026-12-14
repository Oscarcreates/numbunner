import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { allow } from "@/lib/ratelimit";
import { searchNumbers } from "@/lib/providers/telnyx";

const q = z.object({ country: z.string().regex(/^[A-Z]{2}$/), plan: z.enum(["sms", "sms_calls"]) });

export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const parsed = q.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Choose a country and plan." }, { status: 400 });
  if (!(await allow(`search:${user.id}`, 30, 60))) return NextResponse.json({ error: "Slow down a little and try again." }, { status: 429 });
  try {
    const { numbers } = await searchNumbers(parsed.data.country, parsed.data.plan, 6);
    return NextResponse.json({ numbers: numbers.map((n) => n.phone_number) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "We couldn’t load numbers just now. Try again." }, { status: 502 });
  }
}
