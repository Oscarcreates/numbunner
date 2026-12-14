import "server-only";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";

/** pg_cron (via pg_net) and Vercel Cron both send `Authorization: Bearer <CRON_SECRET>`. */
export function cronAuthorized(req: Request) {
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${env().CRON_SECRET}`);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

export function cronHandler(job: () => Promise<unknown>) {
  const run = async (req: Request) => {
    if (!cronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    try {
      return NextResponse.json({ ok: true, result: await job() });
    } catch (e) {
      console.error("[cron]", e);
      return NextResponse.json({ ok: false }, { status: 500 });
    }
  };
  return { GET: run, POST: run };
}
