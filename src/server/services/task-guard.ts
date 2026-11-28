import type { Db } from "./db";
import { dbFailure, fail } from "./result";

/**
 * Task arquivada nao recebe comentario nem anexo ate ser restaurada (conflict).
 * Devolve a recusa, ou null quando pode seguir.
 */
export async function checkTaskOpen(db: Db, taskId: string) {
  const { data: task, error } = await db.from("tasks").select("archived_at").eq("id", taskId).maybeSingle();
  if (error) return dbFailure(error, "ler task");
  if (!task) return fail("not_found");
  if (task.archived_at) return fail("conflict");
  return null;
}
