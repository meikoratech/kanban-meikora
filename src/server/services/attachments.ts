import { z } from "zod";
import type { Db } from "./db";
import { dbFailure, fail, type ServiceResult } from "./result";
import { checkTaskOpen } from "./task-guard";

export const ATTACHMENT_BUCKET = "attachments";
/** O mesmo limite do bucket (migration 0007). */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

const fileName = z.string().trim().min(1).max(255);
const uploadInput = z.object({
  taskId: z.uuid(),
  fileName,
  sizeBytes: z.number().int().positive().max(MAX_ATTACHMENT_BYTES),
});
const addInput = z.object({ taskId: z.uuid(), path: z.string().min(1).max(200), fileName });
const removeInput = z.object({ attachmentId: z.uuid() });

/** Erro do Storage: 403 e "row-level security" sao recusa da policy, o resto e falha. */
function storageFailure(error: { message?: string; statusCode?: string | number } | null, context: string) {
  const status = String((error as { statusCode?: string | number } | null)?.statusCode ?? "");
  if (status === "403" || /row-level security|unauthorized/i.test(error?.message ?? "")) return fail("forbidden");
  if (status === "413" || /size/i.test(error?.message ?? "")) return fail("invalid");
  console.error(`Falha em ${context}:`, status || "storage");
  return fail("failed");
}

/**
 * Primeiro passo do anexo: uma URL assinada para o navegador enviar o arquivo direto
 * ao Storage, sem passar pelo Worker. O caminho e `<task>/<uuid>`: a policy do bucket
 * so aceita a pasta de uma task em que a pessoa pode escrever.
 */
export async function requestAttachmentUpload(
  db: Db,
  input: unknown,
): Promise<ServiceResult<{ path: string; token: string }>> {
  const parsed = uploadInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId } = parsed.data;

  const blocked = await checkTaskOpen(db, taskId);
  if (blocked) return blocked;

  const path = `${taskId}/${crypto.randomUUID()}`;
  const { data, error } = await db.storage.from(ATTACHMENT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return storageFailure(error, "assinar envio");
  return { ok: true, data: { path: data.path, token: data.token } };
}

/** Segundo passo: registra o arquivo ja enviado. Tamanho e tipo vem do Storage, pelo trigger. */
export async function addAttachment(db: Db, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = addInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId, path, fileName: name } = parsed.data;

  const blocked = await checkTaskOpen(db, taskId);
  if (blocked) return blocked;

  const id = crypto.randomUUID();
  const { error } = await db
    .from("task_attachments")
    .insert({ id, task_id: taskId, storage_path: path, file_name: name });
  if (error) return dbFailure(error, "anexar");
  return { ok: true, data: { id } };
}

/**
 * Tira o arquivo do Storage e depois a linha. Na ordem inversa, uma falha no Storage
 * deixaria um arquivo sem linha que ninguem acha para apagar.
 */
export async function removeAttachment(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = removeInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { attachmentId } = parsed.data;

  const { data: row, error: readError } = await db
    .from("task_attachments")
    .select("task_id, storage_path")
    .eq("id", attachmentId)
    .maybeSingle();
  if (readError) return dbFailure(readError, "ler anexo");
  if (!row) return fail("not_found");
  const blocked = await checkTaskOpen(db, row.task_id);
  if (blocked) return blocked;

  const removed = await db.storage.from(ATTACHMENT_BUCKET).remove([row.storage_path]);
  if (removed.error) return storageFailure(removed.error, "apagar arquivo");
  // Sem permissao, o Storage nao da erro: so nao apaga nada.
  if ((removed.data ?? []).length === 0) return fail("forbidden");

  const { data, error } = await db.from("task_attachments").delete().eq("id", attachmentId).select("id");
  if (error) return dbFailure(error, "tirar anexo");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}
