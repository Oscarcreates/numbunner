import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { startOutbound } from "@/lib/voice";
import { allow } from "@/lib/ratelimit";

const Body = z.object({
  numberId: z.uuid(),
  to: z.string().regex(/^\+[1-9]\d{7,14}$/, "Enter the number with its country code, e.g. +44 7700 900123"),
});

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the number." }, { status: 400 });
  if (!(await allow(`call-out:${user.id}`, 10, 600))) {
    return NextResponse.json({ error: "Too many calls in a short time. Wait a few minutes." }, { status: 429 });
  }
  const r = await startOutbound(user.id, parsed.data.numberId, parsed.data.to);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json(r);
}
