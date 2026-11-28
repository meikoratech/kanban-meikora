import type { PostgrestError } from "@supabase/supabase-js";

export type ServiceError = "invalid" | "forbidden" | "conflict" | "not_found" | "failed";

export type ServiceResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: ServiceError };

export const fail = (error: ServiceError) => ({ ok: false, error }) as const;

/** Traduz o erro do Postgres sem repassar a mensagem do banco para a interface. */
export function dbFailure(error: Pick<PostgrestError, "code">, context: string) {
  if (error.code === "42501") return fail("forbidden");
  if (error.code === "23505") return fail("conflict");
  if (error.code === "23514" || error.code === "22P02" || error.code === "23503") return fail("invalid");
  console.error(`Falha em ${context}:`, error.code);
  return fail("failed");
}
