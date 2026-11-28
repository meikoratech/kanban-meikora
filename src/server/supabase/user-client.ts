import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/** Cliente do MCP: age como a pessoa dona do token, e a RLS decide o acesso. */
export function createUserClient(token: string) {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}
