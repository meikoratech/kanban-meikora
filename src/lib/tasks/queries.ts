import type { Db } from "@/server/services/db";
import { escapeLike } from "./search";

/**
 * Leituras de projeto e tasks, usadas no servidor e no navegador. O navegador le
 * direto do Supabase com o token da pessoa: a RLS decide, e o Worker nao gasta CPU.
 */

const TASK_LIMIT = 1000;

const taskListColumns =
  "id, project_id, sequence_id, parent_id, title, state_id, priority, due_date, sort_order, completed_at, archived_at, created_at, updated_at, cover_path, task_assignees(user_id), task_labels(label_id)" as const;

const taskDetailColumns =
  "id, project_id, sequence_id, parent_id, title, description_md, state_id, priority, due_date, sort_order, completed_at, archived_at, task_assignees(user_id), task_labels(label_id)" as const;

export async function listTasks(db: Db, projectId: string) {
  const { data, error } = await db
    .from("tasks")
    .select(taskListColumns)
    .eq("project_id", projectId)
    .is("archived_at", null)
    .order("sort_order")
    .order("sequence_id")
    .limit(TASK_LIMIT);
  if (error) throw new Error(error.code);
  return data;
}

export type TaskListItem = Awaited<ReturnType<typeof listTasks>>[number];

export async function getTask(db: Db, projectId: string, sequenceId: number) {
  const { data, error } = await db
    .from("tasks")
    .select(taskDetailColumns)
    .eq("project_id", projectId)
    .eq("sequence_id", sequenceId)
    .maybeSingle();
  if (error) throw new Error(error.code);
  return data;
}

export type TaskDetail = NonNullable<Awaited<ReturnType<typeof getTask>>>;

export async function listArchivedTasks(db: Db, projectId: string) {
  const { data, error } = await db
    .from("tasks")
    .select("id, sequence_id, title, archived_at")
    .eq("project_id", projectId)
    .not("archived_at", "is", null)
    .order("archived_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.code);
  return data;
}

export async function listStates(db: Db, projectId: string) {
  const { data, error } = await db
    .from("states")
    .select("id, name, group, color, sort_order, is_default")
    .eq("project_id", projectId)
    .order("sort_order");
  if (error) throw new Error(error.code);
  return data;
}

export type ProjectState = Awaited<ReturnType<typeof listStates>>[number];

export async function listLabels(db: Db, projectId: string) {
  const { data, error } = await db
    .from("labels")
    .select("id, name, color")
    .eq("project_id", projectId)
    .order("name");
  if (error) throw new Error(error.code);
  return data;
}

export type ProjectLabel = Awaited<ReturnType<typeof listLabels>>[number];

export async function listAllLabels(db: Db) {
  const { data, error } = await db.from("labels").select("id, name").order("name").limit(TASK_LIMIT);
  if (error) throw new Error(error.code);
  return data;
}

/** Quem tem acesso ao projeto: as linhas de project_members e os admins do workspace. */
export async function listProjectPeople(db: Db, workspaceId: string, projectId: string) {
  const [workspace, project] = await Promise.all([
    db
      .from("workspace_members")
      .select("user_id, role, profiles(full_name, email)")
      .eq("workspace_id", workspaceId)
      .order("created_at"),
    db.from("project_members").select("user_id, role").eq("project_id", projectId),
  ]);
  if (workspace.error) throw new Error(workspace.error.code);
  if (project.error) throw new Error(project.error.code);

  const projectRoles = new Map(project.data.map((member) => [member.user_id, member.role]));
  return workspace.data.map((member) => {
    const isWorkspaceAdmin = member.role === "owner" || member.role === "admin";
    const projectRole = projectRoles.get(member.user_id) ?? null;
    return {
      userId: member.user_id,
      name: member.profiles?.full_name || member.profiles?.email || "",
      email: member.profiles?.email ?? "",
      isWorkspaceAdmin,
      projectRole,
      hasAccess: isWorkspaceAdmin || projectRole !== null,
    };
  });
}

export type ProjectPerson = Awaited<ReturnType<typeof listProjectPeople>>[number];

/** Busca pela descricao no tsvector. O titulo o navegador ja compara com tolerancia a erro. */
export async function searchTaskIds(db: Db, projectId: string, q: string) {
  const { data, error } = await db
    .from("tasks")
    .select("id")
    .eq("project_id", projectId)
    .is("archived_at", null)
    .textSearch("search", q, { config: "portuguese", type: "websearch" })
    .limit(TASK_LIMIT);
  if (error) throw new Error(error.code);
  return data.map((row) => row.id);
}

export async function listSavedViews(db: Db, projectId: string) {
  const { data, error } = await db
    .from("saved_views")
    .select("id, name, filters, display, is_shared, owner_id, profiles(full_name, email)")
    .eq("project_id", projectId)
    .order("name");
  if (error) throw new Error(error.code);
  return data;
}

export type SavedViewRow = Awaited<ReturnType<typeof listSavedViews>>[number];

// --- Entre projetos: Equipe, Minhas tasks e busca global ---------------------------

const PAGE_ROWS = 1000;
export const CROSS_PROJECT_LIMIT = 5000;

/** O PostgREST devolve no maximo 1000 linhas por vez. Contagem cortada nao bateria com o board. */
async function readPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { code: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  while (rows.length < CROSS_PROJECT_LIMIT) {
    const { data, error } = await page(rows.length, rows.length + PAGE_ROWS - 1);
    if (error) throw new Error(error.code);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE_ROWS) break;
  }
  return rows;
}

const crossProjectColumns =
  "id, project_id, sequence_id, title, state_id, priority, due_date, completed_at, projects!inner(identifier, name, color, logo_path, archived_at, workspace_id), states!inner(name, group, sort_order, color), task_assignees(user_id)" as const;

/** Abertas e concluidas desde `doneSince`. Canceladas e projeto arquivado ficam de fora. */
export function listTeamTasks(db: Db, workspaceId: string, doneSince: string) {
  return readPages((from, to) =>
    db
      .from("tasks")
      .select(crossProjectColumns)
      .is("archived_at", null)
      .is("projects.archived_at", null)
      .eq("projects.workspace_id", workspaceId)
      .neq("states.group", "cancelled")
      .or(`completed_at.is.null,completed_at.gte.${doneSince}`)
      .order("id")
      .range(from, to),
  );
}

export type CrossProjectTask = Awaited<ReturnType<typeof listTeamTasks>>[number];

/** O join `mine` so filtra: `task_assignees` continua trazendo todos os responsaveis. */
export function listMyTasks(db: Db, workspaceId: string, userId: string) {
  return readPages((from, to) =>
    db
      .from("tasks")
      .select(`${crossProjectColumns}, mine:task_assignees!inner(user_id)`)
      .eq("mine.user_id", userId)
      .is("archived_at", null)
      .is("completed_at", null)
      .is("projects.archived_at", null)
      .eq("projects.workspace_id", workspaceId)
      .neq("states.group", "cancelled")
      .order("id")
      .range(from, to),
  );
}

/** Minhas tasks abertas com prazo ate `until` (inclusive): o aviso de prazos do sino. */
export async function listMyDeadlines(db: Db, userId: string, until: string) {
  const { data, error } = await db
    .from("tasks")
    .select(
      "id, sequence_id, title, due_date, projects!inner(identifier, archived_at), states!inner(group), mine:task_assignees!inner(user_id)",
    )
    .eq("mine.user_id", userId)
    .is("archived_at", null)
    .is("completed_at", null)
    .is("projects.archived_at", null)
    .not("states.group", "in", "(completed,cancelled)")
    .not("due_date", "is", null)
    .lte("due_date", until)
    .order("due_date")
    .limit(20);
  if (error) throw new Error(error.code);
  return data;
}

export type DeadlineItem = Awaited<ReturnType<typeof listMyDeadlines>>[number];

const overviewColumns =
  "id, project_id, due_date, completed_at, updated_at, projects!inner(archived_at, workspace_id), states!inner(group), task_assignees(user_id)" as const;

/** Tasks nao arquivadas de todos os projetos, so com o necessario para os numeros da visao geral. */
export function listOverviewTasks(db: Db, workspaceId: string) {
  return readPages((from, to) =>
    db
      .from("tasks")
      .select(overviewColumns)
      .is("archived_at", null)
      .is("projects.archived_at", null)
      .eq("projects.workspace_id", workspaceId)
      .order("id")
      .range(from, to),
  );
}

export type OverviewTask = Awaited<ReturnType<typeof listOverviewTasks>>[number];

export async function listWorkspaceProjects(db: Db, workspaceId: string) {
  const { data, error } = await db
    .from("projects")
    .select("id, identifier, name, color")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .order("name");
  if (error) throw new Error(error.code);
  return data;
}

export async function listAllStates(db: Db) {
  const { data, error } = await db.from("states").select("project_id, name, group, sort_order, color").limit(TASK_LIMIT);
  if (error) throw new Error(error.code);
  return data;
}

export async function listWorkspacePeople(db: Db, workspaceId: string) {
  const { data, error } = await db
    .from("workspace_members")
    .select("user_id, profiles(full_name, email)")
    .eq("workspace_id", workspaceId)
    .order("created_at");
  if (error) throw new Error(error.code);
  return data.map((member) => ({
    userId: member.user_id,
    name: member.profiles?.full_name || member.profiles?.email || "",
    email: member.profiles?.email ?? "",
  }));
}

const searchColumns =
  "id, sequence_id, title, projects!inner(identifier, archived_at, workspace_id)" as const;

/** Tasks de qualquer estado pelo titulo, pela descricao ou pelo numero. */
export async function searchWorkspaceTasks(
  db: Db,
  workspaceId: string,
  q: string,
  ref: { identifier: string; sequence: number } | null,
) {
  const base = () =>
    db
      .from("tasks")
      .select(searchColumns)
      .is("archived_at", null)
      .is("projects.archived_at", null)
      .eq("projects.workspace_id", workspaceId);

  const results = await Promise.all(
    ref
      ? [base().eq("projects.identifier", ref.identifier).eq("sequence_id", ref.sequence).limit(1)]
      : [
          base().ilike("title", `%${escapeLike(q)}%`).limit(15),
          base().textSearch("search", q, { config: "portuguese", type: "websearch" }).limit(15),
        ],
  );
  const rows = new Map<string, (typeof results)[number]["data"] extends (infer R)[] | null ? R : never>();
  for (const { data, error } of results) {
    if (error) throw new Error(error.code);
    for (const row of data ?? []) rows.set(row.id, row);
  }
  return [...rows.values()];
}

// --- MCP e historico da task -------------------------------------------------------

const searchableColumns =
  "id, project_id, sequence_id, parent_id, title, state_id, priority, due_date, sort_order, completed_at, created_at, updated_at, projects!inner(identifier, archived_at, workspace_id), states!inner(name, group), task_assignees(user_id, profiles!task_assignees_user_id_fkey(full_name, email)), task_labels(label_id, labels(name))" as const;

/** Tudo o que o board mostraria: nao arquivadas, de qualquer estado, com sub-tasks. */
export function listSearchableTasks(db: Db, workspaceId: string, projectId?: string) {
  return readPages((from, to) => {
    let query = db
      .from("tasks")
      .select(searchableColumns)
      .is("archived_at", null)
      .is("projects.archived_at", null)
      .eq("projects.workspace_id", workspaceId);
    if (projectId) query = query.eq("project_id", projectId);
    return query.order("id").range(from, to);
  });
}

export type SearchableTask = Awaited<ReturnType<typeof listSearchableTasks>>[number];

/** A mesma busca do board (`searchTaskIds`), sem precisar de um projeto. */
export async function searchWorkspaceTaskIds(db: Db, workspaceId: string, q: string, projectId?: string) {
  let query = db
    .from("tasks")
    .select("id, projects!inner(workspace_id)")
    .eq("projects.workspace_id", workspaceId)
    .is("archived_at", null)
    .textSearch("search", q, { config: "portuguese", type: "websearch" });
  if (projectId) query = query.eq("project_id", projectId);
  const { data, error } = await query.limit(CROSS_PROJECT_LIMIT);
  if (error) throw new Error(error.code);
  return data.map((row) => row.id);
}

/** Projeto de cada task aberta, para contar. Mesmo criterio de "aberta" da Equipe. */
export function listOpenTaskProjects(db: Db, workspaceId: string) {
  return readPages((from, to) =>
    db
      .from("tasks")
      .select("project_id, projects!inner(workspace_id, archived_at), states!inner(group)")
      .is("archived_at", null)
      .is("projects.archived_at", null)
      .eq("projects.workspace_id", workspaceId)
      .not("states.group", "in", "(completed,cancelled)")
      .order("id")
      .range(from, to),
  );
}

/** Descricao e ultimo comentario, para a previa ao passar o mouse no card. */
export async function getTaskPreview(db: Db, taskId: string) {
  const [task, comment] = await Promise.all([
    db.from("tasks").select("description_md").eq("id", taskId).maybeSingle(),
    db
      .from("task_comments")
      .select("body_md, created_at, profiles(full_name, email)")
      .eq("task_id", taskId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (task.error) throw new Error(task.error.code);
  if (comment.error) throw new Error(comment.error.code);
  return { description: task.data?.description_md ?? "", comment: comment.data };
}

/** Comentarios, atividade e anexos mais recentes, da web e do Claude. */
export async function listTaskHistory(db: Db, taskId: string, limit: number) {
  const [comments, activity, attachments] = await Promise.all([
    db
      .from("task_comments")
      .select("id, author_id, body_md, source, created_at, edited_at, profiles(full_name, email)")
      .eq("task_id", taskId)
      .order("created_at", { ascending: false })
      .limit(limit),
    db
      .from("task_activity")
      .select("id, source, verb, field, old_value, new_value, created_at, profiles(full_name, email)")
      .eq("task_id", taskId)
      .order("id", { ascending: false })
      .limit(limit),
    db
      .from("task_attachments")
      .select("id, file_name, mime_type, size_bytes, storage_path, created_at, profiles(full_name, email)")
      .eq("task_id", taskId)
      .order("created_at")
      .limit(100),
  ]);
  if (comments.error) throw new Error(comments.error.code);
  if (activity.error) throw new Error(activity.error.code);
  if (attachments.error) throw new Error(attachments.error.code);
  return { comments: comments.data, activity: activity.data, attachments: attachments.data };
}

export type TaskHistory = Awaited<ReturnType<typeof listTaskHistory>>;

// --- Notificacoes ------------------------------------------------------------------

export const NOTIFICATION_LIMIT = 30;

/** As mais recentes e a contagem de nao lidas. A RLS so devolve as da propria pessoa. */
export async function listNotifications(db: Db) {
  const [list, unread] = await Promise.all([
    db
      .from("notifications")
      .select(
        "id, type, payload, read_at, created_at, actor:profiles!notifications_actor_id_fkey(full_name, email), tasks(sequence_id, title, projects(identifier))",
      )
      .order("created_at", { ascending: false })
      .limit(NOTIFICATION_LIMIT),
    db.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  if (list.error) throw new Error(list.error.code);
  if (unread.error) throw new Error(unread.error.code);
  return { items: list.data, unread: unread.count ?? 0 };
}

export type NotificationItem = Awaited<ReturnType<typeof listNotifications>>["items"][number];
