import { addDays } from "@/lib/dates";
import { isOpenGroup, NONE, type StateGroup } from "./filters";

/**
 * Conta da tela Equipe. Vale a mesma regra do board: toda task nao arquivada, sub-tasks
 * inclusive, em projeto nao arquivado. Com varios responsaveis, a task conta para cada
 * pessoa, e o total geral conta a task uma vez so.
 */

export const DONE_COLUMN = "done";

export type TeamTask = {
  id: string;
  project_id: string;
  due_date: string | null;
  task_assignees: { user_id: string }[];
  states: { name: string; group: StateGroup };
};
export type TeamState = { project_id: string; name: string; group: StateGroup; sort_order: number; color: string | null };
export type TeamPerson = { userId: string; name: string };

export type TeamColumn = { key: string; name: string; color: string | null };
export type TeamRow<T> = {
  key: string;
  name: string;
  open: number;
  overdue: number;
  dueSoon: number;
  cells: Record<string, T[]>;
};

const GROUP_ORDER: StateGroup[] = ["backlog", "unstarted", "started"];
const DUE_SOON_DAYS = 7;
const DONE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Concluidas de quanto tempo para tras entram na coluna de concluidas. */
export const doneSince = (now: number = Date.now()) => new Date(now - DONE_WINDOW_MS).toISOString();

const columnKey = (group: StateGroup, name: string) => `${group}:${name}`;

/** Estado de mesmo nome e grupo em projetos diferentes vira uma coluna so. */
export function buildTeamColumns(states: TeamState[], projectIds: ReadonlySet<string>): TeamColumn[] {
  const columns = new Map<string, TeamColumn & { group: StateGroup; order: number }>();
  for (const state of states) {
    if (!projectIds.has(state.project_id) || !GROUP_ORDER.includes(state.group)) continue;
    const key = columnKey(state.group, state.name);
    const known = columns.get(key);
    if (!known || state.sort_order < known.order) {
      columns.set(key, { key, name: state.name, color: state.color, group: state.group, order: state.sort_order });
    }
  }
  return [...columns.values()]
    .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || a.order - b.order)
    .map(({ key, name, color }) => ({ key, name, color }));
}

export function buildTeamRows<T extends TeamTask>(
  tasks: T[],
  args: { people: TeamPerson[]; noneLabel: string; selected: readonly string[]; today: string },
): { rows: TeamRow<T>[]; totalOpen: number } {
  const { people, noneLabel, selected, today } = args;
  const candidates = [...people.map((person) => ({ key: person.userId, name: person.name })), { key: NONE, name: noneLabel }];
  const rows = new Map<string, TeamRow<T>>(
    candidates
      .filter((row) => selected.length === 0 || selected.includes(row.key))
      .map((row) => [row.key, { ...row, open: 0, overdue: 0, dueSoon: 0, cells: {} }]),
  );

  const limit = addDays(today, DUE_SOON_DAYS);
  const countedOpen = new Set<string>();
  for (const task of tasks) {
    const open = isOpenGroup(task.states.group);
    const owners = task.task_assignees.length ? task.task_assignees.map((row) => row.user_id) : [NONE];
    const key = open ? columnKey(task.states.group, task.states.name) : DONE_COLUMN;
    for (const owner of owners) {
      const row = rows.get(owner);
      if (!row) continue;
      (row.cells[key] ??= []).push(task);
      if (!open) continue;
      countedOpen.add(task.id);
      row.open += 1;
      if (task.due_date && task.due_date < today) row.overdue += 1;
      else if (task.due_date && task.due_date <= limit) row.dueSoon += 1;
    }
  }
  return { rows: [...rows.values()], totalOpen: countedOpen.size };
}

/** Filtros da tela Equipe: `?project=WEB,OKN&person=<id>,none&view=list`. */
export type TeamQuery = { projects: string[]; people: string[]; view: "matrix" | "list" };

export function parseTeamQuery(params: URLSearchParams): TeamQuery {
  const read = (name: string) =>
    [...new Set(params.getAll(name).flatMap((value) => value.split(",")).filter(Boolean))].sort();
  return {
    projects: read("project"),
    people: read("person"),
    view: params.get("view") === "list" ? "list" : "matrix",
  };
}

export function serializeTeamQuery(query: TeamQuery): string {
  const params = new URLSearchParams();
  if (query.view === "list") params.set("view", "list");
  if (query.projects.length) params.set("project", [...query.projects].sort().join(","));
  if (query.people.length) params.set("person", [...query.people].sort().join(","));
  return params.toString();
}
