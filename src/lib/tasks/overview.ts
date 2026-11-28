import { addDays } from "@/lib/dates";
import type { StateGroup } from "./filters";

/** Numeros de cada projeto na tela Projetos. Canceladas nao entram no progresso. */

export type OverviewInput = {
  project_id: string;
  due_date: string | null;
  completed_at: string | null;
  updated_at: string;
  states: { group: StateGroup };
  task_assignees: { user_id: string }[];
};

export type ProjectStats = {
  total: number;
  byGroup: Record<Exclude<StateGroup, "cancelled">, number>;
  overdue: number;
  dueSoon: number;
  people: string[];
  lastUpdate: string | null;
};

const emptyStats = (): ProjectStats => ({
  total: 0,
  byGroup: { backlog: 0, unstarted: 0, started: 0, completed: 0 },
  overdue: 0,
  dueSoon: 0,
  people: [],
  lastUpdate: null,
});

export function buildProjectStats(tasks: OverviewInput[], today: string): Map<string, ProjectStats> {
  const result = new Map<string, ProjectStats>();
  const soon = addDays(today, 7);
  const people = new Map<string, Set<string>>();
  for (const task of tasks) {
    let stats = result.get(task.project_id);
    if (!stats) result.set(task.project_id, (stats = emptyStats()));
    if (!stats.lastUpdate || task.updated_at > stats.lastUpdate) stats.lastUpdate = task.updated_at;
    const group = task.states.group;
    if (group === "cancelled") continue;
    stats.total += 1;
    stats.byGroup[group] += 1;
    if (group === "completed") continue;
    if (task.due_date && task.due_date < today) stats.overdue += 1;
    else if (task.due_date && task.due_date <= soon) stats.dueSoon += 1;
    const set = people.get(task.project_id) ?? new Set<string>();
    for (const row of task.task_assignees) set.add(row.user_id);
    people.set(task.project_id, set);
  }
  for (const [projectId, set] of people) result.get(projectId)!.people = [...set];
  return result;
}

export function sumStats(all: Iterable<ProjectStats>) {
  const total = { open: 0, started: 0, overdue: 0 };
  for (const stats of all) {
    total.open += stats.total - stats.byGroup.completed;
    total.started += stats.byGroup.started;
    total.overdue += stats.overdue;
  }
  return total;
}
