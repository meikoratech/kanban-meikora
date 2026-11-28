import { z } from "zod";
import { taskDisplaySchema, taskFiltersSchema } from "@/lib/tasks/filters";
import type { Json } from "@/types/database";
import type { Db } from "./db";
import { dbFailure, fail, type ServiceResult } from "./result";

const name = z.string().trim().min(1).max(100);

const createInput = z.object({
  ownerId: z.uuid(),
  projectId: z.uuid(),
  name,
  filters: taskFiltersSchema,
  display: taskDisplaySchema,
  isShared: z.boolean().default(false),
});

/** Grava o mesmo formato que a URL carrega. Quem pode compartilhar a RLS decide. */
export async function createSavedView(db: Db, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const view = parsed.data;

  const { data, error } = await db
    .from("saved_views")
    .insert({
      owner_id: view.ownerId,
      project_id: view.projectId,
      name: view.name,
      filters: view.filters as Json,
      display: view.display as Json,
      is_shared: view.isShared,
    })
    .select("id")
    .single();
  if (error) return dbFailure(error, "salvar visão");
  return { ok: true, data: { id: data.id } };
}

const updateInput = z
  .object({
    id: z.uuid(),
    name: name.optional(),
    filters: taskFiltersSchema.optional(),
    display: taskDisplaySchema.optional(),
    isShared: z.boolean().optional(),
  })
  .refine(
    (fields) =>
      fields.name !== undefined ||
      fields.filters !== undefined ||
      fields.display !== undefined ||
      fields.isShared !== undefined,
    { error: "Nada para alterar" },
  );

export async function updateSavedView(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = updateInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { id, name: newName, filters, display, isShared } = parsed.data;

  const { data, error } = await db
    .from("saved_views")
    .update({
      ...(newName !== undefined && { name: newName }),
      ...(filters !== undefined && { filters: filters as Json }),
      ...(display !== undefined && { display: display as Json }),
      ...(isShared !== undefined && { is_shared: isShared }),
    })
    .eq("id", id)
    .select("id");
  if (error) return dbFailure(error, "alterar visão");
  // Visao de outra pessoa: a RLS nao da erro, so nao acha a linha.
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

const deleteInput = z.object({ id: z.uuid() });

export async function deleteSavedView(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = deleteInput.safeParse(input);
  if (!parsed.success) return fail("invalid");

  const { data, error } = await db.from("saved_views").delete().eq("id", parsed.data.id).select("id");
  if (error) return dbFailure(error, "apagar visão");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}
