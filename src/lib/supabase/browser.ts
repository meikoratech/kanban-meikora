import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database";

/** Cliente do navegador: age como a pessoa logada e so usa a chave publica. */
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
