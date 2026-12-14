/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Loose database typing so the client doesn't infer `never`. Row shapes live in
 * lib/types.ts. Replace with `supabase gen types typescript` output once the
 * project is linked.
 */
type AnyTable = { Row: Record<string, any>; Insert: Record<string, any>; Update: Record<string, any>; Relationships: [] };

export type Database = {
  public: {
    Tables: Record<string, AnyTable>;
    Views: Record<string, never>;
    Functions: Record<string, { Args: Record<string, any>; Returns: any }>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
