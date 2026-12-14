import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export type SessionUser = { id: string; email: string; profile: Profile };

/**
 * Data access layer: the one place that reads the session. Verified with
 * getUser() (asks the Auth server), memoised per request.
 */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).single();
  return {
    id: data.user.id,
    email: data.user.email ?? "",
    profile: (profile as Profile) ?? {
      id: data.user.id,
      full_name: "",
      phone: null,
      country: "Nigeria",
      created_at: data.user.created_at,
    },
  };
});

export async function requireUser(next?: string): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
  return user;
}

export const isAdmin = cache(async (userId: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("admins").select("user_id").eq("user_id", userId).maybeSingle();
  return Boolean(data);
});

export async function requireAdmin() {
  const user = await requireUser("/admin");
  if (!(await isAdmin(user.id))) redirect("/dashboard");
  return user;
}
