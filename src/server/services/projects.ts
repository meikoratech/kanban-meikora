import { z } from "zod";
import type { Db } from "./db";
import { dbFailure, fail, type ServiceResult } from "./result";

const name = z.string().trim().min(1).max(100);
const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .nullish();
const identifier = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9]{1,9}$/);
const description = z.string().trim().max(2000).nullish();

const createInput = z.object({
  workspaceId: z.uuid(),
  name,
  identifier,
  description,
  color,
});

/** Estados padrao e o criador como admin vem do trigger projects_seed. */
export async function createProject(
  db: Db,
  input: unknown,
): Promise<ServiceResult<{ id: string | null; identifier: string }>> {
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { workspaceId, ...fields } = parsed.data;

  // Sem select: a policy de leitura usa uma funcao stable, que ainda nao enxerga a
  // linha criada por este comando, e o RETURNING seria recusado.
  const { error } = await db.from("projects").insert({
    workspace_id: workspaceId,
    name: fields.name,
    identifier: fields.identifier,
    description: fields.description || null,
    color: fields.color ?? null,
  });
  if (error) return dbFailure(error, "criar projeto");

  // Outro comando ja enxerga a linha. Se esta leitura falhar o projeto existe do mesmo
  // jeito, e devolver erro faria quem chamou tentar criar de novo.
  const { data, error: readError } = await db
    .from("projects")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("identifier", fields.identifier)
    .maybeSingle();
  if (readError) console.error("Falha em ler projeto criado:", readError.code);
  return { ok: true, data: { id: data?.id ?? null, identifier: fields.identifier } };
}

const updateInput = z.object({ projectId: z.uuid(), name, identifier, description, color });

export async function updateProject(db: Db, input: unknown): Promise<ServiceResult<{ identifier: string }>> {
  const parsed = updateInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { projectId, ...fields } = parsed.data;

  const { data, error } = await db
    .from("projects")
    .update({
      name: fields.name,
      identifier: fields.identifier,
      description: fields.description || null,
      color: fields.color ?? null,
    })
    .eq("id", projectId)
    .select("identifier");
  if (error) return dbFailure(error, "editar projeto");
  if (data.length === 0) return fail("forbidden");
  return { ok: true, data: { identifier: data[0].identifier } };
}

// Mesmo formato que a migration 0012 aceita: <project_id>/<nome>.<png|jpg|webp>.
const logoPath = z.string().regex(/^[0-9a-f-]{36}\/[A-Za-z0-9-]{1,64}\.(png|jpg|webp)$/).nullable();
const logoInput = z.object({ projectId: z.uuid(), logoPath });

/**
 * Aponta o projeto para a logo ja enviada ao Storage, ou tira a logo (null). O banco
 * confere a pasta e se o arquivo existe; quem pode e o admin do projeto (RLS).
 */
export async function setProjectLogo(
  db: Db,
  input: unknown,
): Promise<ServiceResult<{ previous: string | null }>> {
  const parsed = logoInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { projectId, logoPath: path } = parsed.data;
  if (path && !path.startsWith(`${projectId}/`)) return fail("invalid");

  const { data: current, error: readError } = await db
    .from("projects")
    .select("logo_path")
    .eq("id", projectId)
    .maybeSingle();
  if (readError) return dbFailure(readError, "ler logo do projeto");
  if (!current) return fail("not_found");

  const { data, error } = await db.from("projects").update({ logo_path: path }).eq("id", projectId).select("id");
  if (error) return dbFailure(error, "trocar logo do projeto");
  if (data.length === 0) return fail("forbidden");
  return { ok: true, data: { previous: current.logo_path } };
}

const projectRole = z.enum(["admin", "member", "viewer"]);
const memberInput = z.object({ projectId: z.uuid(), userId: z.uuid(), role: projectRole });

export async function addProjectMember(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = memberInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { projectId, userId, role } = parsed.data;

  const { error } = await db.from("project_members").insert({ project_id: projectId, user_id: userId, role });
  if (error) return dbFailure(error, "adicionar membro ao projeto");
  return { ok: true };
}

export async function updateProjectMember(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = memberInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { projectId, userId, role } = parsed.data;

  const { data, error } = await db
    .from("project_members")
    .update({ role })
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) return dbFailure(error, "alterar papel no projeto");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

const removeMemberInput = z.object({ projectId: z.uuid(), userId: z.uuid() });

export async function removeProjectMember(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = removeMemberInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { projectId, userId } = parsed.data;

  const { data, error } = await db
    .from("project_members")
    .delete()
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) return dbFailure(error, "remover membro do projeto");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

const stateGroup = z.enum(["backlog", "unstarted", "started", "completed", "cancelled"]);
const createStateInput = z.object({ projectId: z.uuid(), name, group: stateGroup, color });

export async function createState(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = createStateInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { projectId, name: stateName, group, color: stateColor } = parsed.data;

  const { data: last, error: readError } = await db
    .from("states")
    .select("sort_order")
    .eq("project_id", projectId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (readError) return dbFailure(readError, "ler estados");

  const { error } = await db.from("states").insert({
    project_id: projectId,
    name: stateName,
    group,
    color: stateColor ?? null,
    sort_order: (last?.sort_order ?? 0) + 1,
  });
  if (error) return dbFailure(error, "criar estado");
  return { ok: true };
}

const updateStateInput = z.object({
  stateId: z.uuid(),
  name,
  group: stateGroup,
  color,
  isDefault: z.boolean().optional(),
});

/** Marcar como padrao desmarca o anterior no trigger. Desmarcar nao existe: sempre ha um. */
export async function updateState(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = updateStateInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { stateId, name: stateName, group, color: stateColor, isDefault } = parsed.data;

  const { data, error } = await db
    .from("states")
    .update({
      name: stateName,
      group,
      color: stateColor ?? null,
      ...(isDefault && { is_default: true }),
    })
    .eq("id", stateId)
    .select("id");
  if (error) return dbFailure(error, "editar estado");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

const moveStateInput = z.object({ stateId: z.uuid(), direction: z.enum(["up", "down"]) });

/** Troca a posicao com o vizinho, o que muda a ordem das colunas. */
export async function moveState(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = moveStateInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { stateId, direction } = parsed.data;

  const { data: state, error: readError } = await db
    .from("states")
    .select("project_id, sort_order")
    .eq("id", stateId)
    .maybeSingle();
  if (readError) return dbFailure(readError, "ler estado");
  if (!state) return fail("not_found");

  const { data: neighbor, error: neighborError } = await (direction === "up"
    ? db
        .from("states")
        .select("id, sort_order")
        .eq("project_id", state.project_id)
        .lt("sort_order", state.sort_order)
        .order("sort_order", { ascending: false })
    : db
        .from("states")
        .select("id, sort_order")
        .eq("project_id", state.project_id)
        .gt("sort_order", state.sort_order)
        .order("sort_order")
  )
    .limit(1)
    .maybeSingle();
  if (neighborError) return dbFailure(neighborError, "ler estado vizinho");
  if (!neighbor) return { ok: true };

  const moved = await db.from("states").update({ sort_order: neighbor.sort_order }).eq("id", stateId).select("id");
  if (moved.error) return dbFailure(moved.error, "reordenar estado");
  if (moved.data.length === 0) return fail("forbidden");

  const swapped = await db.from("states").update({ sort_order: state.sort_order }).eq("id", neighbor.id);
  if (swapped.error) return dbFailure(swapped.error, "reordenar estado");
  return { ok: true };
}

const deleteStateInput = z.object({ stateId: z.uuid(), moveToStateId: z.uuid() });

/** Apagar estado com tasks exige dizer para onde elas vao. O estado padrao fica. */
export async function deleteState(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = deleteStateInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { stateId, moveToStateId } = parsed.data;
  if (stateId === moveToStateId) return fail("invalid");

  const { data: states, error: readError } = await db
    .from("states")
    .select("id, project_id, name, is_default")
    .in("id", [stateId, moveToStateId]);
  if (readError) return dbFailure(readError, "ler estados");
  const state = states.find((row) => row.id === stateId);
  const target = states.find((row) => row.id === moveToStateId);
  if (!state || !target || state.project_id !== target.project_id) return fail("not_found");
  if (state.is_default) return fail("invalid");

  // So admin do projeto escreve em states. Sem esta prova, um membro comum moveria
  // as tasks (que ele pode editar) e so entao teria o delete ignorado pela RLS.
  const probe = await db.from("states").update({ name: state.name }).eq("id", stateId).select("id");
  if (probe.error) return dbFailure(probe.error, "conferir permissão");
  if (probe.data.length === 0) return fail("forbidden");

  const moved = await db.from("tasks").update({ state_id: moveToStateId }).eq("state_id", stateId);
  if (moved.error) return dbFailure(moved.error, "mover tasks do estado");

  const { data, error } = await db.from("states").delete().eq("id", stateId).select("id");
  if (error) return dbFailure(error, "apagar estado");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

const createLabelInput = z.object({ projectId: z.uuid(), name, color });

export async function createLabel(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = createLabelInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { projectId, name: labelName, color: labelColor } = parsed.data;

  const { error } = await db
    .from("labels")
    .insert({ project_id: projectId, name: labelName, color: labelColor ?? null });
  if (error) return dbFailure(error, "criar label");
  return { ok: true };
}

const updateLabelInput = z.object({ labelId: z.uuid(), name, color });

export async function updateLabel(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = updateLabelInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { labelId, name: labelName, color: labelColor } = parsed.data;

  const { data, error } = await db
    .from("labels")
    .update({ name: labelName, color: labelColor ?? null })
    .eq("id", labelId)
    .select("id");
  if (error) return dbFailure(error, "editar label");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

const deleteLabelInput = z.object({ labelId: z.uuid() });

export async function deleteLabel(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = deleteLabelInput.safeParse(input);
  if (!parsed.success) return fail("invalid");

  const { data, error } = await db.from("labels").delete().eq("id", parsed.data.labelId).select("id");
  if (error) return dbFailure(error, "apagar label");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

/** Papel efetivo no projeto, igual a app_private.project_role_for. */
export async function getProjectAccess(db: Db, workspaceId: string, projectId: string, userId: string) {
  const [workspace, project] = await Promise.all([
    db.from("workspace_members").select("role").eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle(),
    db.from("project_members").select("role").eq("project_id", projectId).eq("user_id", userId).maybeSingle(),
  ]);
  const workspaceRole = workspace.data?.role;
  const role = workspaceRole === "owner" || workspaceRole === "admin" ? "admin" : (project.data?.role ?? null);
  return { role, canWrite: role === "admin" || role === "member", isAdmin: role === "admin" };
}
