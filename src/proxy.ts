import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Skip static files, images, the offline page and its service worker, webhooks and cron (they authenticate themselves).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|sw.js|offline.html|api/webhooks|api/cron|api/m/).*)"],
};
