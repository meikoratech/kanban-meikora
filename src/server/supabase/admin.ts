import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../types/database.ts";

/**
 * Unico lugar que conhece a service role, que ignora a RLS.
 * Serve so para o que a pessoa nao pode fazer com o proprio token: enviar o convite
 * do Auth e, na fase 6, ler a fila de e-mail. Nunca use no MCP nem para consultar dados.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada");
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
