import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { publicApi } from "./api";
import { unregisterPush } from "./push";
import { supabase } from "./supabase";

type ServerSession = { access_token: string; refresh_token: string };
type AuthValue = {
  session: Session | null;
  ready: boolean;
  signIn: (identifier: string, password: string) => Promise<void>;
  signUp: (input: Record<string, string>) => Promise<{ confirm?: string }>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const value: AuthValue = {
    session,
    ready,
    // Our server checks the password (with the website's limits) and hands back a session.
    async signIn(identifier, password) {
      const r = await publicApi<{ session: ServerSession }>("/auth/sign-in", { identifier, password });
      await supabase.auth.setSession(r.session);
    },
    async signUp(input) {
      const r = await publicApi<{ session?: ServerSession; confirm?: string }>("/auth/sign-up", input);
      if (r.session) await supabase.auth.setSession(r.session);
      return { confirm: r.confirm };
    },
    async signOut() {
      await unregisterPush(); // while the session is still valid
      await supabase.auth.signOut({ scope: "local" });
    },
  };
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
