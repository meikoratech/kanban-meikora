import { z } from "zod";
import { mentionsToPlain } from "@/lib/comments/mentions";
import { todayIso } from "@/lib/dates";
import { t } from "@/lib/strings-pt";
import {
  compareBy,
  matchesFilters,
  taskFiltersSchema,
  type StateGroup,
} from "@/lib/tasks/filters";
import {
  CROSS_PROJECT_LIMIT,
  listAllStates,
  listOpenTaskProjects,
  listSearchableTasks,
  listTaskHistory,
  listTeamTasks,
  listWorkspacePeople,
  listWorkspaceProjects,
  searchWorkspaceTaskIds,
  type SearchableTask,
} from "@/lib/tasks/queries";
import { parseTaskRef } from "@/lib/tasks/search";
import { buildTeamColumns, buildTeamRows, DONE_COLUMN, doneSince } from "@/lib/tasks/team";
import type { Db } from "./db";
import { fail, type ServiceResult } from "./result";

/** As leituras de lib/tasks lancam o codigo do banco. Aqui isso vira resultado. */
async function reading<T>(context: string, read: () => Promise<T>): Promise<ServiceResult<T>> {
  try {
    return { ok: true, data: await read() } as ServiceResult<T>;
  } catch (error) {
    console.error(`Falha em ${context}:`, error instanceof Error ? error.message : "desconhecida");
    return fail("failed");
  }
}

const personName = (profile: { full_name: string | null; email: string } | null) =>
  profile?.full_name || profile?.email || "";

const searchInput = z.object({
  workspaceId: z.uuid(),
  projectId: z.uuid().optional(),
  filters: taskFiltersSchema,
  today: z.iso.date().optional(),
});

export type FoundTask = {
  identifier: string;
  title: string;
  state: string;
  stateGroup: StateGroup;
  priority: SearchableTask["priority"];
  dueDate: string | null;
  completedAt: string | null;
  parent: string | null;
  assignees: string[];
  labels: string[];
};

const refOf = (task: SearchableTask) => `${task.projects.identifier}-${task.sequence_id}`;

/**
 * Busca com a mesma regra do board: `matchesFilters`, sobre as mesmas tasks. Os
 * numeros batem com a tela porque nao existe uma segunda versao do filtro em SQL.
 * Prazo mais proximo primeiro, sem prazo por ultimo.
 */
export async function searchTasks(
  db: Db,
  input: unknown,
): Promise<ServiceResult<{ tasks: FoundTask[]; truncated: boolean }>> {
  const parsed = searchInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { workspaceId, projectId, filters } = parsed.data;
  const today = parsed.data.today ?? todayIso();

  return reading("buscar tasks", async () => {
    // O board so vai ao banco com dois caracteres ou mais, e um numero de task nao usa a descricao.
    const usesText = filters.q.length >= 2 && !parseTaskRef(filters.q);
    const [rows, textHits] = await Promise.all([
      listSearchableTasks(db, workspaceId, projectId),
      usesText ? searchWorkspaceTaskIds(db, workspaceId, filters.q, projectId) : Promise.resolve([]),
    ]);
    const hits = new Set(textHits);
    const refs = new Map(rows.map((row) => [row.id, refOf(row)]));

    const found = rows
      .filter((row) =>
        matchesFilters(row, filters, {
          today,
          identifier: row.projects.identifier,
          groupOfState: () => row.states.group,
          textHits: hits,
        }),
      )
      .sort((a, b) => compareBy("due")(a, b) || refOf(a).localeCompare(refOf(b)));

    return {
      truncated: rows.length >= CROSS_PROJECT_LIMIT,
      tasks: found.map((row) => ({
        identifier: refOf(row),
        title: row.title,
        state: row.states.name,
        stateGroup: row.states.group,
        priority: row.priority,
        dueDate: row.due_date,
        completedAt: row.completed_at,
        parent: row.parent_id ? (refs.get(row.parent_id) ?? null) : null,
        assignees: row.task_assignees.map((assignee) => personName(assignee.profiles)),
        labels: row.task_labels.map((label) => label.labels?.name ?? "").filter(Boolean),
      })),
    };
  });
}

const workspaceInput = z.object({ workspaceId: z.uuid() });

export type ProjectOverview = { identifier: string; name: string; openTasks: number };

/** Projetos que a pessoa enxerga. A RLS corta os demais. */
export async function projectsOverview(db: Db, input: unknown): Promise<ServiceResult<ProjectOverview[]>> {
  const parsed = workspaceInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { workspaceId } = parsed.data;

  return reading("listar projetos", async () => {
    const [projects, open] = await Promise.all([
      listWorkspaceProjects(db, workspaceId),
      listOpenTaskProjects(db, workspaceId),
    ]);
    const counts = new Map<string, number>();
    for (const task of open) counts.set(task.project_id, (counts.get(task.project_id) ?? 0) + 1);
    return projects.map((project) => ({
      identifier: project.identifier,
      name: project.name,
      openTasks: counts.get(project.id) ?? 0,
    }));
  });
}

const workloadInput = z.object({
  workspaceId: z.uuid(),
  projectId: z.uuid().optional(),
  today: z.iso.date().optional(),
});

export type WorkloadRow = {
  name: string;
  open: number;
  overdue: number;
  dueSoon: number;
  byState: Record<string, number>;
  doneLast7Days: number;
};

/** A mesma conta da tela Equipe, sobre a mesma consulta (`buildTeamRows`). */
export async function teamWorkload(
  db: Db,
  input: unknown,
): Promise<ServiceResult<{ rows: WorkloadRow[]; totalOpen: number }>> {
  const parsed = workloadInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { workspaceId, projectId } = parsed.data;
  const today = parsed.data.today ?? todayIso();

  return reading("calcular a carga da equipe", async () => {
    const [tasks, states, people, projects] = await Promise.all([
      listTeamTasks(db, workspaceId, doneSince()),
      listAllStates(db),
      listWorkspacePeople(db, workspaceId),
      listWorkspaceProjects(db, workspaceId),
    ]);
    const projectIds = new Set(projects.map((project) => project.id).filter((id) => !projectId || id === projectId));
    const columns = buildTeamColumns(states, projectIds);
    const { rows, totalOpen } = buildTeamRows(
      tasks.filter((task) => projectIds.has(task.project_id)),
      { people, noneLabel: t.team.noAssignee, selected: [], today },
    );
    return {
      totalOpen,
      rows: rows.map((row) => ({
        name: row.name,
        open: row.open,
        overdue: row.overdue,
        dueSoon: row.dueSoon,
        byState: Object.fromEntries(columns.map((column) => [column.name, row.cells[column.key]?.length ?? 0])),
        doneLast7Days: row.cells[DONE_COLUMN]?.length ?? 0,
      })),
    };
  });
}

const detailInput = z.object({ taskId: z.uuid() });

const HISTORY_LIMIT = 10;

/** Task completa para o MCP, com sub-tasks e os 10 ultimos comentarios e atividades. */
export async function taskDetail(db: Db, input: unknown) {
  const parsed = detailInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { taskId } = parsed.data;

  return reading("ler task", async () => {
    const [task, subtasks, history] = await Promise.all([
      db
        .from("tasks")
        .select(
          "sequence_id, title, description_md, priority, start_date, due_date, completed_at, archived_at, created_at, updated_at, parent:parent_id(sequence_id), projects!inner(identifier), states!inner(name, group), task_assignees(profiles!task_assignees_user_id_fkey(full_name, email)), task_labels(labels(name))",
        )
        .eq("id", taskId)
        .maybeSingle(),
      db
        .from("tasks")
        .select("sequence_id, title, states!inner(name)")
        .eq("parent_id", taskId)
        .is("archived_at", null)
        .order("sequence_id")
        .limit(25),
      listTaskHistory(db, taskId, HISTORY_LIMIT),
    ]);
    if (task.error) throw new Error(task.error.code);
    if (subtasks.error) throw new Error(subtasks.error.code);
    if (!task.data) return null;

    const { identifier } = task.data.projects;
    const ref = (sequence: number) => `${identifier}-${sequence}`;
    const parent = task.data.parent as unknown as { sequence_id: number } | null;
    return {
      identifier: ref(task.data.sequence_id),
      title: task.data.title,
      description_md: task.data.description_md,
      state: task.data.states.name,
      state_group: task.data.states.group,
      priority: task.data.priority,
      start_date: task.data.start_date,
      due_date: task.data.due_date,
      completed_at: task.data.completed_at,
      archived: Boolean(task.data.archived_at),
      created_at: task.data.created_at,
      updated_at: task.data.updated_at,
      parent: parent ? ref(parent.sequence_id) : null,
      assignees: task.data.task_assignees.map((row) => ({
        name: personName(row.profiles),
        email: row.profiles?.email ?? "",
      })),
      labels: task.data.task_labels.map((row) => row.labels?.name ?? "").filter(Boolean),
      subtasks: subtasks.data.map((row) => ({
        identifier: ref(row.sequence_id),
        title: row.title,
        state: row.states.name,
      })),
      comments: history.comments.map((row) => ({
        author: personName(row.profiles),
        source: row.source,
        created_at: row.created_at,
        edited: Boolean(row.edited_at),
        // A mencao sai como "@Nome": o link com o id nao serve para o Claude.
        body_md: mentionsToPlain(row.body_md),
      })),
      attachments: history.attachments.map((row) => ({
        file_name: row.file_name,
        mime_type: row.mime_type,
        size_bytes: row.size_bytes,
        uploaded_by: personName(row.profiles),
        created_at: row.created_at,
      })),
      activity: history.activity.map((row) => ({
        actor: personName(row.profiles),
        source: row.source,
        verb: row.verb,
        field: row.field,
        old_value: row.old_value,
        new_value: row.new_value,
        created_at: row.created_at,
      })),
    };
  });
}

