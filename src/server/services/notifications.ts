import { z } from "zod";
import type { Db } from "./db";
import { dbFailure, fail, type ServiceResult } from "./result";

const markInput = z.union([
  z.object({ ids: z.array(z.uuid()).min(1).max(100), read: z.boolean().default(true) }),
  z.object({ all: z.literal(true) }),
]);

/**
 * Marca como lida ou nao lida. Quem cria as notificacoes sao os triggers, e a RLS so
 * deixa a pessoa mexer nas proprias. `all` marca todas as nao lidas.
 */
export async function markNotifications(db: Db, input: unknown): Promise<ServiceResult<{ count: number }>> {
  const parsed = markInput.safeParse(input);
  if (!parsed.success) return fail("invalid");

  const now = new Date().toISOString();
  const query =
    "all" in parsed.data
      ? db.from("notifications").update({ read_at: now }).is("read_at", null)
      : db
          .from("notifications")
          .update({ read_at: parsed.data.read ? now : null })
          .in("id", parsed.data.ids);
  const { data, error } = await query.select("id");
  if (error) return dbFailure(error, "marcar notificacoes");
  if (!("all" in parsed.data) && data.length === 0) return fail("not_found");
  return { ok: true, data: { count: data.length } };
}
