import { z } from "zod";
import type { Db } from "./db";
import { dbFailure, fail, type ServiceResult } from "./result";
import { checkTaskOpen } from "./task-guard";

const body = z.string().trim().min(1).max(100_000);
const addInput = z.object({ taskId: z.uuid(), bodyMd: body });
const updateInput = z.object({ commentId: z.uuid(), bodyMd: body });
const deleteInput = z.object({ commentId: z.uuid() });

/**
 * O autor e o canal vem do banco. Mencoes vao no proprio texto, como
 * `[@Nome](mention:<uuid>)`, e o trigger avisa quem foi citado.
 */
export async function addComment(db: Db, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = addInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId, bodyMd } = parsed.data;

  const blocked = await checkTaskOpen(db, taskId);
  if (blocked) return blocked;

  // O id sai daqui: o insert com RETURNING passaria pela policy de leitura de novo.
  const id = crypto.randomUUID();
  const { error } = await db.from("task_comments").insert({ id, task_id: taskId, body_md: bodyMd });
  if (error) return dbFailure(error, "comentar");
  return { ok: true, data: { id } };
}

async function findComment(db: Db, commentId: string) {
  return db.from("task_comments").select("task_id").eq("id", commentId).maybeSingle();
}

/** So o autor edita. Com RLS, editar o de outra pessoa volta zero linhas. */
export async function updateComment(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = updateInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { commentId, bodyMd } = parsed.data;

  const { data: comment, error: readError } = await findComment(db, commentId);
  if (readError) return dbFailure(readError, "ler comentario");
  if (!comment) return fail("not_found");
  const blocked = await checkTaskOpen(db, comment.task_id);
  if (blocked) return blocked;

  const { data, error } = await db
    .from("task_comments")
    .update({ body_md: bodyMd })
    .eq("id", commentId)
    .select("id");
  if (error) return dbFailure(error, "editar comentario");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

export async function deleteComment(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = deleteInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { commentId } = parsed.data;

  const { data: comment, error: readError } = await findComment(db, commentId);
  if (readError) return dbFailure(readError, "ler comentario");
  if (!comment) return fail("not_found");
  const blocked = await checkTaskOpen(db, comment.task_id);
  if (blocked) return blocked;

  const { data, error } = await db.from("task_comments").delete().eq("id", commentId).select("id");
  if (error) return dbFailure(error, "apagar comentario");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}
