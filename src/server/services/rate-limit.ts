import type { Db } from "./db";

const RATE_LIMITED = "MR429";
const DEFAULT_WAIT_SECONDS = 60;

export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; reason: "limit"; retryAfterSeconds: number }
  | { allowed: false; reason: "mfa" }
  | { allowed: false; reason: "failed" };

/**
 * Registra uma chamada do MCP. Quem conta e o trigger `mcp_calls_rate_limit`, no banco,
 * porque cada instancia do Worker tem a propria memoria. Falha em contar nega a chamada:
 * com o banco fora do ar, a tool tambem nao funcionaria.
 */
export async function registerMcpCall(db: Db): Promise<RateLimitResult> {
  const { error } = await db.from("mcp_calls").insert({});
  if (!error) return { allowed: true };
  if (error.code === RATE_LIMITED) {
    const seconds = Number(error.hint);
    return {
      allowed: false,
      reason: "limit",
      retryAfterSeconds: Number.isFinite(seconds) && seconds > 0 ? seconds : DEFAULT_WAIT_SECONDS,
    };
  }
  // A unica recusa da RLS aqui e a do segundo fator: cliente autorizado sem o codigo.
  if (error.code === "42501") return { allowed: false, reason: "mfa" };
  console.error("Falha em registrar chamada do MCP:", error.code);
  return { allowed: false, reason: "failed" };
}
