import { z } from "zod";
import { sortBetween } from "@/lib/tasks/order";
import type { Db } from "./db";
import { dbFailure, fail, type ServiceError, type ServiceResult } from "./result";

const title = z.string().trim().min(1).max(300);
const priority = z.enum(["none", "low", "medium", "high", "urgent"]);
// Prazo entre 2000 e 2100: barra datas como 0002-12-25, que o campo de data gera no meio da digitacao.
const dueDate = z.iso
  .date()
  .refine((value) => value >= "2000-01-01" && value <= "2100-12-31")
  .nullable();
const description = z.string().max(100_000);

const createInput = z.object({
  projectId: z.uuid(),
  title,
  stateId: z.uuid().optional(),
  parentId: z.uuid().optional(),
  priority: priority.optional(),
  dueDate: dueDate.optional(),
  descriptionMd: description.optional(),
  /** Do "+" de uma raia de pessoa. */
  assigneeId: z.uuid().optional(),
  /** Escolhidos no formulario de nova task. */
  assigneeIds: z.array(z.uuid()).max(25).optional(),
  labelId: z.uuid().optional(),
  /** Do modelo de task ou de duplicar. */
  labelIds: z.array(z.uuid()).max(25).optional(),
});

/**
 * Cria no fim da coluna, ja com prioridade, prazo, descricao e responsaveis quando
 * vierem. O "+" de uma raia manda a pessoa ou a label daquela raia.
 */
export async function createTask(
  db: Db,
  input: unknown,
): Promise<ServiceResult<{ id: string; sequenceId: number }>> {
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { projectId, assigneeId, assigneeIds = [], labelId, labelIds = [], ...task } = parsed.data;
  const assignees = [...new Set([...assigneeIds, ...(assigneeId ? [assigneeId] : [])])];
  const labels = [...new Set([...labelIds, ...(labelId ? [labelId] : [])])];

  const result = await createTasks(db, {
    projectId,
    tasks: [{ ...task, assigneeIds: assignees, labelIds: labels }],
  });
  if (!result.ok) return result;
  if (result.data.incomplete) return fail(result.data.incomplete.error);
  return { ok: true, data: result.data.tasks[0] };
}

export const MAX_BATCH = 25;

const batchInput = z.object({
  projectId: z.uuid(),
  tasks: z
    .array(
      z.object({
        title,
        descriptionMd: description.optional(),
        stateId: z.uuid().optional(),
        parentId: z.uuid().optional(),
        priority: priority.optional(),
        dueDate: dueDate.optional(),
        assigneeIds: z.array(z.uuid()).max(MAX_BATCH).default([]),
        labelIds: z.array(z.uuid()).max(MAX_BATCH).default([]),
      }),
    )
    .min(1)
    .max(MAX_BATCH),
});

export type CreatedTasks = {
  tasks: { id: string; sequenceId: number }[];
  /** As tasks existem, mas esta etapa falhou. Criar de novo duplicaria tudo. */
  incomplete: { step: "assignees" | "labels"; error: ServiceError } | null;
};

/**
 * Cria um lote em um insert so, com a numeracao em ordem. Cada task por vez custaria
 * varias requisicoes por item, e o Worker tem limite de requisicoes por chamada.
 */
export async function createTasks(db: Db, input: unknown): Promise<ServiceResult<CreatedTasks>> {
  const parsed = batchInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { projectId, tasks } = parsed.data;

  let defaultState: string | undefined;
  if (tasks.some((task) => !task.stateId)) {
    const { data, error } = await db
      .from("states")
      .select("id")
      .eq("project_id", projectId)
      .order("is_default", { ascending: false })
      .order("sort_order")
      .limit(1)
      .maybeSingle();
    if (error) return dbFailure(error, "buscar o estado padrão");
    if (!data) return fail("not_found");
    defaultState = data.id;
  }

  const lastByState = new Map<string, number | null>();
  for (const stateId of new Set(tasks.map((task) => task.stateId ?? (defaultState as string)))) {
    const last = await lastInColumn(db, projectId, stateId);
    if (last.error) return dbFailure(last.error, "buscar o fim da coluna");
    lastByState.set(stateId, last.sortOrder);
  }

  const rows = tasks.map((task) => {
    const stateId = task.stateId ?? (defaultState as string);
    const sortOrder = sortBetween(lastByState.get(stateId) ?? null, null);
    lastByState.set(stateId, sortOrder);
    return {
      // O trigger tasks_assign_sequence substitui este valor.
      sequence_id: 0,
      project_id: projectId,
      title: task.title,
      description_md: task.descriptionMd ?? "",
      state_id: stateId,
      parent_id: task.parentId ?? null,
      priority: task.priority ?? ("none" as const),
      due_date: task.dueDate ?? null,
      sort_order: sortOrder,
    };
  });

  const { data, error } = await db.from("tasks").insert(rows).select("id, sequence_id");
  if (error) return dbFailure(error, "criar tasks");

  // O trigger numera na ordem do insert, entao o numero diz qual linha e qual entrada.
  const created = [...data].sort((a, b) => a.sequence_id - b.sequence_id);
  const assignees = tasks.flatMap((task, index) =>
    [...new Set(task.assigneeIds)].map((userId) => ({ task_id: created[index].id, user_id: userId })),
  );
  const labels = tasks.flatMap((task, index) =>
    [...new Set(task.labelIds)].map((labelId) => ({ task_id: created[index].id, label_id: labelId })),
  );
  const result = created.map((row) => ({ id: row.id, sequenceId: row.sequence_id }));

  if (assignees.length > 0) {
    const assigned = await db.from("task_assignees").insert(assignees);
    if (assigned.error) {
      const { error: reason } = dbFailure(assigned.error, "definir responsáveis das tasks novas");
      return { ok: true, data: { tasks: result, incomplete: { step: "assignees", error: reason } } };
    }
  }
  if (labels.length > 0) {
    const labeled = await db.from("task_labels").insert(labels);
    if (labeled.error) {
      const { error: reason } = dbFailure(labeled.error, "definir labels das tasks novas");
      return { ok: true, data: { tasks: result, incomplete: { step: "labels", error: reason } } };
    }
  }
  return { ok: true, data: { tasks: result, incomplete: null } };
}

const updateInput = z
  .object({
    taskId: z.uuid(),
    title: title.optional(),
    descriptionMd: description.optional(),
    priority: priority.optional(),
    dueDate: dueDate.optional(),
  })
  .refine(
    (fields) =>
      fields.title !== undefined ||
      fields.descriptionMd !== undefined ||
      fields.priority !== undefined ||
      fields.dueDate !== undefined,
    { error: "Nada para alterar" },
  );

/** Campos simples. Estado e ordem passam por moveTask. */
export async function updateTask(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = updateInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId, title: newTitle, descriptionMd, priority: newPriority, dueDate: newDue } = parsed.data;

  const { data, error } = await db
    .from("tasks")
    .update({
      ...(newTitle !== undefined && { title: newTitle }),
      ...(descriptionMd !== undefined && { description_md: descriptionMd }),
      ...(newPriority !== undefined && { priority: newPriority }),
      ...(newDue !== undefined && { due_date: newDue }),
    })
    .eq("id", taskId)
    .select("id");
  if (error) return dbFailure(error, "editar task");
  // Sem policy, o update nao da erro: so nao acha a linha.
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

const moveInput = z.object({
  taskId: z.uuid(),
  stateId: z.uuid(),
  prevId: z.uuid().nullish(),
  nextId: z.uuid().nullish(),
});

/**
 * Muda estado e ordem. As posicoes vem do banco, nao do navegador. Um vizinho que
 * outra pessoa acabou de mover e ignorado. Colunas apertadas o trigger renumera.
 */
export async function moveTask(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = moveInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId, stateId, prevId, nextId } = parsed.data;

  const ids = [taskId, prevId, nextId].filter((id): id is string => Boolean(id));
  const { data: rows, error: readError } = await db
    .from("tasks")
    .select("id, project_id, state_id, sort_order, archived_at")
    .in("id", ids);
  if (readError) return dbFailure(readError, "ler vizinhos da task");

  const task = rows.find((row) => row.id === taskId);
  if (!task) return fail("not_found");

  const neighbor = (id?: string | null) => {
    const row = id && id !== taskId ? rows.find((candidate) => candidate.id === id) : undefined;
    return row && row.state_id === stateId && row.project_id === task.project_id && !row.archived_at
      ? row.sort_order
      : null;
  };
  const prev = neighbor(prevId);
  const next = neighbor(nextId);

  let sortOrder: number;
  if (next !== null) {
    sortOrder = sortBetween(prev, next);
  } else {
    // Sem vizinho abaixo, vai para o fim de verdade, mesmo com a tela desatualizada.
    const last = await lastInColumn(db, task.project_id, stateId, taskId);
    if (last.error) return dbFailure(last.error, "buscar o fim da coluna");
    sortOrder = sortBetween(last.sortOrder, null);
  }

  const { data, error } = await db
    .from("tasks")
    .update({ state_id: stateId, sort_order: sortOrder })
    .eq("id", taskId)
    .select("id");
  if (error) return dbFailure(error, "mover task");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

const taskIdInput = z.object({ taskId: z.uuid() });

/** Arquiva a task e as sub-tasks abertas dela. Pelo MCP tambem so existe arquivar. */
export async function archiveTask(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = taskIdInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId } = parsed.data;

  const { data, error } = await db
    .from("tasks")
    .update({ archived_at: new Date().toISOString() })
    .or(`id.eq.${taskId},parent_id.eq.${taskId}`)
    .is("archived_at", null)
    .select("id");
  if (error) return dbFailure(error, "arquivar task");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

/** Restaura a task e as sub-tasks arquivadas junto com ela. */
export async function unarchiveTask(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = taskIdInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId } = parsed.data;

  const { data: task, error: readError } = await db
    .from("tasks")
    .select("archived_at")
    .eq("id", taskId)
    .maybeSingle();
  if (readError) return dbFailure(readError, "ler task arquivada");
  if (!task) return fail("not_found");
  if (!task.archived_at) return { ok: true };

  const { data, error } = await db
    .from("tasks")
    .update({ archived_at: null })
    .or(`id.eq.${taskId},parent_id.eq.${taskId}`)
    .eq("archived_at", task.archived_at)
    .select("id");
  if (error) return dbFailure(error, "restaurar task");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

const assigneeInput = z.object({ taskId: z.uuid(), userId: z.uuid(), assigned: z.boolean() });

export async function setTaskAssignee(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = assigneeInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId, userId, assigned } = parsed.data;

  const { error } = assigned
    ? await db
        .from("task_assignees")
        .upsert({ task_id: taskId, user_id: userId }, { onConflict: "task_id,user_id", ignoreDuplicates: true })
    : await db.from("task_assignees").delete().eq("task_id", taskId).eq("user_id", userId);
  if (error) return dbFailure(error, "alterar responsável");
  return { ok: true };
}

const labelInput = z.object({ taskId: z.uuid(), labelId: z.uuid(), attached: z.boolean() });

export async function setTaskLabel(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = labelInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId, labelId, attached } = parsed.data;

  const { error } = attached
    ? await db
        .from("task_labels")
        .upsert({ task_id: taskId, label_id: labelId }, { onConflict: "task_id,label_id", ignoreDuplicates: true })
    : await db.from("task_labels").delete().eq("task_id", taskId).eq("label_id", labelId);
  if (error) return dbFailure(error, "alterar label");
  return { ok: true };
}

const reassignInput = z
  .object({ taskId: z.uuid(), fromUserId: z.uuid().nullable(), toUserId: z.uuid().nullable() })
  .refine((fields) => fields.fromUserId !== fields.toUserId, { error: "Nada para trocar" });

/**
 * Arrastar entre raias: a pessoa de origem sai, a de destino entra e os demais
 * ficam. Entra primeiro: se a escrita falhar no meio, a task nao fica sem ninguem.
 */
export async function reassignTask(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = reassignInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId, fromUserId, toUserId } = parsed.data;

  if (toUserId) {
    const { error } = await db
      .from("task_assignees")
      .upsert({ task_id: taskId, user_id: toUserId }, { onConflict: "task_id,user_id", ignoreDuplicates: true });
    if (error) return dbFailure(error, "trocar responsável");
  }
  if (fromUserId) {
    const { data, error } = await db
      .from("task_assignees")
      .delete()
      .eq("task_id", taskId)
      .eq("user_id", fromUserId)
      .select("task_id");
    if (error) return dbFailure(error, "trocar responsável");
    // Sem destino para confirmar a permissao, zero linhas e recusa da RLS.
    if (data.length === 0 && !toUserId) return fail("forbidden");
  }
  return { ok: true };
}

const swapLabelInput = z
  .object({ taskId: z.uuid(), fromLabelId: z.uuid().nullable(), toLabelId: z.uuid().nullable() })
  .refine((fields) => fields.fromLabelId !== fields.toLabelId, { error: "Nada para trocar" });

/** O mesmo arrasto da troca de responsavel, nas raias de label. */
export async function swapTaskLabel(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = swapLabelInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId, fromLabelId, toLabelId } = parsed.data;

  if (toLabelId) {
    const { error } = await db
      .from("task_labels")
      .upsert({ task_id: taskId, label_id: toLabelId }, { onConflict: "task_id,label_id", ignoreDuplicates: true });
    if (error) return dbFailure(error, "trocar label");
  }
  if (fromLabelId) {
    const { data, error } = await db
      .from("task_labels")
      .delete()
      .eq("task_id", taskId)
      .eq("label_id", fromLabelId)
      .select("task_id");
    if (error) return dbFailure(error, "trocar label");
    if (data.length === 0 && !toLabelId) return fail("forbidden");
  }
  return { ok: true };
}

const changeInput = z
  .object({
    taskId: z.uuid(),
    title: title.optional(),
    descriptionMd: description.optional(),
    priority: priority.optional(),
    dueDate: dueDate.optional(),
    stateId: z.uuid().optional(),
    addAssigneeIds: z.array(z.uuid()).max(MAX_BATCH).default([]),
    removeAssigneeIds: z.array(z.uuid()).max(MAX_BATCH).default([]),
    addLabelIds: z.array(z.uuid()).max(MAX_BATCH).default([]),
    removeLabelIds: z.array(z.uuid()).max(MAX_BATCH).default([]),
  })
  .refine(
    (fields) =>
      fields.title !== undefined ||
      fields.descriptionMd !== undefined ||
      fields.priority !== undefined ||
      fields.dueDate !== undefined ||
      fields.stateId !== undefined ||
      fields.addAssigneeIds.length + fields.removeAssigneeIds.length + fields.addLabelIds.length + fields.removeLabelIds.length > 0,
    { error: "Nada para alterar" },
  );

/**
 * Altera so o que veio. Task arquivada fica como esta ate ser restaurada (conflict),
 * como na tela. Pedir o estado atual nao mexe na ordem da coluna. Quem remove precisa
 * mandar quem de fato esta na task: linha faltando na volta e recusa da RLS.
 */
export async function changeTask(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = changeInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId, stateId, addAssigneeIds, removeAssigneeIds, addLabelIds, removeLabelIds, ...fields } = parsed.data;

  const { data: task, error: readError } = await db
    .from("tasks")
    .select("state_id, archived_at")
    .eq("id", taskId)
    .maybeSingle();
  if (readError) return dbFailure(readError, "ler task");
  if (!task) return fail("not_found");
  if (task.archived_at) return fail("conflict");

  if (Object.values(fields).some((value) => value !== undefined)) {
    const updated = await updateTask(db, { taskId, ...fields });
    if (!updated.ok) return updated;
  }
  if (stateId && stateId !== task.state_id) {
    const moved = await moveTask(db, { taskId, stateId });
    if (!moved.ok) return moved;
  }

  // Entra primeiro: se a escrita falhar no meio, a task nao fica sem ninguem.
  if (addAssigneeIds.length > 0) {
    const { error } = await db.from("task_assignees").upsert(
      addAssigneeIds.map((userId) => ({ task_id: taskId, user_id: userId })),
      { onConflict: "task_id,user_id", ignoreDuplicates: true },
    );
    if (error) return dbFailure(error, "adicionar responsáveis");
  }
  if (removeAssigneeIds.length > 0) {
    const { data, error } = await db
      .from("task_assignees")
      .delete()
      .eq("task_id", taskId)
      .in("user_id", removeAssigneeIds)
      .select("user_id");
    if (error) return dbFailure(error, "remover responsáveis");
    if (data.length < removeAssigneeIds.length) return fail("forbidden");
  }
  if (addLabelIds.length > 0) {
    const { error } = await db.from("task_labels").upsert(
      addLabelIds.map((labelId) => ({ task_id: taskId, label_id: labelId })),
      { onConflict: "task_id,label_id", ignoreDuplicates: true },
    );
    if (error) return dbFailure(error, "adicionar labels");
  }
  if (removeLabelIds.length > 0) {
    const { data, error } = await db
      .from("task_labels")
      .delete()
      .eq("task_id", taskId)
      .in("label_id", removeLabelIds)
      .select("label_id");
    if (error) return dbFailure(error, "remover labels");
    if (data.length < removeLabelIds.length) return fail("forbidden");
  }
  return { ok: true };
}

async function lastInColumn(db: Db, projectId: string, stateId: string, exceptId?: string) {
  let query = db
    .from("tasks")
    .select("sort_order")
    .eq("project_id", projectId)
    .eq("state_id", stateId)
    .is("archived_at", null);
  if (exceptId) query = query.neq("id", exceptId);
  const { data, error } = await query.order("sort_order", { ascending: false }).limit(1).maybeSingle();
  return { error, sortOrder: data?.sort_order ?? null };
}
