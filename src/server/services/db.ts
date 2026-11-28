import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/** Cliente ja autenticado como a pessoa. A RLS decide o que ele pode fazer. */
export type Db = SupabaseClient<Database>;
