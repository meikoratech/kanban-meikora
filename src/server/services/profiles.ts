import { z } from "zod";
import type { Db } from "./db";
import { dbFailure, fail, type ServiceResult } from "./result";

const nameInput = z.object({
  userId: z.uuid(),
  // Espacos repetidos viram um so: o nome aparece em chips, menções e e-mails.
  fullName: z
    .string()
    .transform((value) => value.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1).max(120)),
});

/**
 * Troca o nome que aparece no Kanban (responsáveis, comentários, menções e e-mails).
 * A policy profiles_update só deixa cada pessoa mudar o próprio perfil: zero linhas é recusa.
 */
export async function updateOwnName(db: Db, input: unknown): Promise<ServiceResult<{ fullName: string }>> {
  const parsed = nameInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { userId, fullName } = parsed.data;

  const { data, error } = await db.from("profiles").update({ full_name: fullName }).eq("id", userId).select("id");
  if (error) return dbFailure(error, "salvar o nome");
  if (data.length === 0) return fail("forbidden");

  // O nome tambem vai para os metadados do Auth, que o convite usa. Falhar aqui nao desfaz o perfil.
  const auth = await db.auth.updateUser({ data: { full_name: fullName } });
  if (auth.error) console.error("Falha ao salvar o nome no Auth:", auth.error.code);
  return { ok: true, data: { fullName } };
}
