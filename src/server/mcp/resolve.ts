import {
  listAllLabels,
  listLabels,
  listProjectPeople,
  listStates,
  listWorkspacePeople,
  type ProjectPerson,
} from "@/lib/tasks/queries";
import { pathOf } from "@/lib/docs/tree";
import { normalizeText, parseTaskRef } from "@/lib/tasks/search";
import type { Db } from "@/server/services/db";
import { ToolError } from "./kit";

/** Traduz identificadores humanos (WEB-12, e-mail, nome) e diz as opcoes quando nao acha. */

const OPTIONS_SHOWN = 25;

export const listOptions = (options: string[]) => {
  if (options.length === 0) return "nenhuma disponível para você";
  const shown = options.slice(0, OPTIONS_SHOWN).join(", ");
  return options.length > OPTIONS_SHOWN ? `${shown} e mais ${options.length - OPTIONS_SHOWN}` : shown;
};

export async function resolveWorkspace(db: Db, userId: string): Promise<string> {
  const { data, error } = await db
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.code);
  if (!data) throw new ToolError("Você não faz parte de nenhum workspace. Peça um convite a um admin.");
  return data.workspace_id;
}

export type ProjectRef = { id: string; identifier: string; name: string };

/** A RLS esconde o que a pessoa nao pode ver: fora do projeto, ele simplesmente nao existe. */
export async function resolveProject(db: Db, workspaceId: string, input: string): Promise<ProjectRef> {
  const { data, error } = await db
    .from("projects")
    .select("id, identifier, name, archived_at")
    .eq("workspace_id", workspaceId)
    .order("identifier");
  if (error) throw new Error(error.code);

  const wanted = input.trim().toUpperCase();
  const project = data.find((row) => row.identifier === wanted);
  if (project?.archived_at) {
    throw new ToolError(`projeto '${wanted}' está arquivado. Restaure na web, em Projetos, para usar.`);
  }
  if (project) return { id: project.id, identifier: project.identifier, name: project.name };

  const options = data.filter((row) => !row.archived_at).map((row) => row.identifier);
  throw new ToolError(`projeto '${input}' não existe ou você não tem acesso; opções: ${listOptions(options)}`);
}

export type TaskRef = {
  id: string;
  ref: string;
  project: ProjectRef;
  archived: boolean;
  assigneeIds: string[];
  labelIds: string[];
};

export async function resolveTask(db: Db, workspaceId: string, input: string): Promise<TaskRef> {
  const parsed = parseTaskRef(input);
  if (!parsed) throw new ToolError(`'${input}' não é um identificador de task. Use o formato WEB-12.`);

  const project = await resolveProject(db, workspaceId, parsed.identifier);
  const { data, error } = await db
    .from("tasks")
    .select("id, archived_at, task_assignees(user_id), task_labels(label_id)")
    .eq("project_id", project.id)
    .eq("sequence_id", parsed.sequence)
    .maybeSingle();
  if (error) throw new Error(error.code);

  const ref = `${parsed.identifier}-${parsed.sequence}`;
  if (!data) throw new ToolError(`task ${ref} não existe. Use search_tasks com project='${parsed.identifier}' para ver as tasks.`);
  return {
    id: data.id,
    ref,
    project,
    archived: Boolean(data.archived_at),
    assigneeIds: data.task_assignees.map((row) => row.user_id),
    labelIds: data.task_labels.map((row) => row.label_id),
  };
}

type Named = { id: string; name: string };

/** Nome sem diferenciar maiuscula e acento. Serve para estados e labels. */
export function matchNamed<T extends Named>(items: T[], input: string, kind: string, where: string): T {
  const wanted = normalizeText(input);
  const found = items.find((item) => normalizeText(item.name) === wanted);
  if (found) return found;
  throw new ToolError(`${kind} '${input}' não existe em ${where}; opções: ${listOptions(items.map((item) => item.name))}`);
}

export const loadStates = (db: Db, projectId: string) => listStates(db, projectId);
export const loadLabels = (db: Db, projectId: string) => listLabels(db, projectId);

export type Person = { userId: string; name: string; email: string; hasAccess: boolean };

const describePerson = (person: Person) => `${person.name} (${person.email})`;

/** "me" ou "eu", e-mail, nome completo ou parte do nome, desde que so uma pessoa combine. */
export function matchPerson(people: Person[], input: string, userId: string): Person {
  const wanted = normalizeText(input);
  if (wanted === "me" || wanted === "eu") {
    const me = people.find((person) => person.userId === userId);
    if (me) return me;
  }
  const byEmail = people.find((person) => person.email.toLowerCase() === wanted);
  if (byEmail) return byEmail;
  const byName = people.filter((person) => normalizeText(person.name) === wanted);
  if (byName.length === 1) return byName[0];

  const partial = byName.length > 1 ? byName : people.filter((person) => normalizeText(person.name).includes(wanted));
  if (partial.length === 1) return partial[0];
  if (partial.length > 1) {
    throw new ToolError(`'${input}' combina com mais de uma pessoa: ${listOptions(partial.map(describePerson))}. Use o e-mail.`);
  }
  throw new ToolError(`pessoa '${input}' não encontrada; opções: ${listOptions(people.map(describePerson))}`);
}

/** Para atribuir: alem de existir, a pessoa precisa ter acesso ao projeto. */
export function matchAssignable(people: Person[], input: string, userId: string, projectIdentifier: string): Person {
  const person = matchPerson(people, input, userId);
  if (person.hasAccess) return person;
  throw new ToolError(
    `${person.name} não tem acesso ao projeto ${projectIdentifier}. Peça a um admin do projeto para adicionar, ou escolha outra pessoa: ${listOptions(people.filter((other) => other.hasAccess).map(describePerson))}`,
  );
}

export async function loadProjectPeople(db: Db, workspaceId: string, projectId: string): Promise<(Person & { role: string | null })[]> {
  const people: ProjectPerson[] = await listProjectPeople(db, workspaceId, projectId);
  return people.map((person) => ({
    userId: person.userId,
    name: person.name,
    email: person.email,
    hasAccess: person.hasAccess,
    role: person.isWorkspaceAdmin ? "admin" : person.projectRole,
  }));
}

export async function loadWorkspacePeople(db: Db, workspaceId: string): Promise<Person[]> {
  const people = await listWorkspacePeople(db, workspaceId);
  return people.map((person) => ({ ...person, hasAccess: true }));
}

/** Label pelo nome, em um projeto ou em todos os que a pessoa enxerga. */
export async function resolveLabelFilter(db: Db, input: string, projectId?: string): Promise<string[]> {
  const labels = projectId ? await listLabels(db, projectId) : await listAllLabels(db);
  const wanted = normalizeText(input);
  const ids = labels.filter((label) => normalizeText(label.name) === wanted).map((label) => label.id);
  if (ids.length > 0) return ids;
  const names = [...new Set(labels.map((label) => label.name))];
  throw new ToolError(`label '${input}' não existe; opções: ${listOptions(names)}`);
}

type PageRow = { id: string; parent_id: string | null; title: string; sort_order: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Caminho legivel, como "Guias / Deploy". */
export const pagePath = (pages: PageRow[], id: string) =>
  pathOf(pages, id)
    .map((page) => page.title)
    .join(" / ");

/**
 * Pagina pelo id ou pelo titulo (sem diferenciar maiuscula e acento). Titulo repetido
 * pede o id, com o caminho de cada uma para o Claude escolher.
 */
export function matchPage<T extends PageRow>(pages: T[], input: string, projectIdentifier: string): T {
  const wanted = input.trim();
  if (UUID.test(wanted)) {
    const byId = pages.find((page) => page.id === wanted.toLowerCase());
    if (byId) return byId;
    throw new ToolError(`página '${input}' não existe no projeto ${projectIdentifier}. Use list_pages para ver as páginas.`);
  }
  const normalized = normalizeText(wanted);
  const byTitle = pages.filter((page) => normalizeText(page.title) === normalized);
  if (byTitle.length === 1) return byTitle[0];
  if (byTitle.length > 1) {
    const options = byTitle.map((page) => `${pagePath(pages, page.id)} (page_id ${page.id})`);
    throw new ToolError(`há ${byTitle.length} páginas '${input}' em ${projectIdentifier}: ${listOptions(options)}. Use o page_id.`);
  }
  throw new ToolError(
    `página '${input}' não existe em ${projectIdentifier}; opções: ${listOptions(pages.map((page) => page.title))}. Use list_pages para ver os ids.`,
  );
}
