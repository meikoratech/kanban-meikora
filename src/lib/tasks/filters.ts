import { z } from "zod";
import { dueBucket } from "@/lib/dates";
import { compareTasks } from "./order";
import { matchTitle, parseTaskRef } from "./search";

/**
 * Filtros e exibicao da tela de tasks. A URL e a fonte da verdade: o mesmo link abre
 * igual para qualquer pessoa, e "salvar visao" grava este mesmo formato.
 * Por isso "Eu" vira o id da pessoa na URL, e nao uma palavra que mudaria com quem abre.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const NONE = "none";

export const PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;
export const STATE_GROUPS = ["backlog", "unstarted", "started", "completed", "cancelled"] as const;
export const DUE_FILTERS = ["overdue", "today", "week", "none"] as const;
export const GROUP_BY = ["state", "assignee", "priority", "label", "due", "none"] as const;
export const ORDER_BY = ["manual", "due", "priority", "created", "updated"] as const;
export const LAYOUTS = ["board", "list", "calendar"] as const;

export type Priority = (typeof PRIORITIES)[number];
export type StateGroup = (typeof STATE_GROUPS)[number];
export type DueFilter = (typeof DUE_FILTERS)[number];
export type GroupBy = (typeof GROUP_BY)[number];
export type OrderBy = (typeof ORDER_BY)[number];
export type Layout = (typeof LAYOUTS)[number];

const idOrNone = z.string().refine((value) => value === NONE || UUID.test(value));
const isoDate = z.iso.date();
const list = <T extends z.ZodType>(item: T) => z.array(item).max(100).default([]);

export const taskFiltersSchema = z.object({
  assignees: list(idOrNone),
  states: list(z.string().regex(UUID)),
  stateGroups: list(z.enum(STATE_GROUPS)),
  priorities: list(z.enum(PRIORITIES)),
  labels: list(idOrNone),
  due: list(z.enum(DUE_FILTERS)),
  dueFrom: isoDate.nullable().default(null),
  dueTo: isoDate.nullable().default(null),
  q: z.string().trim().max(200).default(""),
});

export const taskDisplaySchema = z.object({
  layout: z.enum(LAYOUTS).default("board"),
  groupBy: z.enum(GROUP_BY).default("state"),
  orderBy: z.enum(ORDER_BY).default("manual"),
});

export type TaskFilters = z.infer<typeof taskFiltersSchema>;
export type TaskDisplay = z.infer<typeof taskDisplaySchema>;
export type TaskQuery = { filters: TaskFilters; display: TaskDisplay };

export const emptyFilters: TaskFilters = taskFiltersSchema.parse({});
export const defaultDisplay: TaskDisplay = taskDisplaySchema.parse({});

const uniqueSorted = <T extends string>(values: T[]) => [...new Set(values)].sort();

/** Valor invalido na URL e ignorado, nao derruba a tela. */
function readList<T extends string>(params: URLSearchParams, name: string, valid: (value: string) => boolean): T[] {
  const raw = params.getAll(name).flatMap((value) => value.split(","));
  return uniqueSorted(raw.filter(valid) as T[]);
}

const isOneOf = (options: readonly string[]) => (value: string) => options.includes(value);
const isIdOrNone = (value: string) => idOrNone.safeParse(value).success;
const isId = (value: string) => UUID.test(value);
const readDate = (params: URLSearchParams, name: string) => {
  const parsed = isoDate.safeParse(params.get(name));
  return parsed.success ? parsed.data : null;
};
const readEnum = <T extends string>(options: readonly T[], value: string | null, fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;

export function parseTaskQuery(params: URLSearchParams): TaskQuery {
  return {
    filters: {
      assignees: readList(params, "assignee", isIdOrNone),
      states: readList(params, "state", isId),
      stateGroups: readList<StateGroup>(params, "stateGroup", isOneOf(STATE_GROUPS)),
      priorities: readList<Priority>(params, "priority", isOneOf(PRIORITIES)),
      labels: readList(params, "label", isIdOrNone),
      due: readList<DueFilter>(params, "due", isOneOf(DUE_FILTERS)),
      dueFrom: readDate(params, "dueFrom"),
      dueTo: readDate(params, "dueTo"),
      q: (params.get("q") ?? "").trim().slice(0, 200),
    },
    display: {
      layout: readEnum(LAYOUTS, params.get("view"), "board"),
      groupBy: readEnum(GROUP_BY, params.get("group"), "state"),
      orderBy: readEnum(ORDER_BY, params.get("sort"), "manual"),
    },
  };
}

/** Ordem fixa dos parametros e dos valores: a mesma visao sempre gera o mesmo texto. */
export function serializeTaskQuery({ filters, display }: TaskQuery): string {
  const params = new URLSearchParams();
  const putList = (name: string, values: string[]) => {
    if (values.length > 0) params.set(name, uniqueSorted(values).join(","));
  };
  if (display.layout !== "board") params.set("view", display.layout);
  if (display.groupBy !== "state") params.set("group", display.groupBy);
  if (display.orderBy !== "manual") params.set("sort", display.orderBy);
  putList("assignee", filters.assignees);
  putList("state", filters.states);
  putList("stateGroup", filters.stateGroups);
  putList("priority", filters.priorities);
  putList("label", filters.labels);
  putList("due", filters.due);
  if (filters.dueFrom) params.set("dueFrom", filters.dueFrom);
  if (filters.dueTo) params.set("dueTo", filters.dueTo);
  if (filters.q.trim()) params.set("q", filters.q.trim());
  return params.toString();
}

export function hasActiveFilters(filters: TaskFilters): boolean {
  return serializeTaskQuery({ filters, display: defaultDisplay }) !== "";
}

export type FilterableTask = {
  id: string;
  title: string;
  sequence_id: number;
  state_id: string;
  priority: Priority;
  due_date: string | null;
  task_assignees: { user_id: string }[];
  task_labels: { label_id: string }[];
};

export type FilterContext = {
  today: string;
  identifier: string;
  groupOfState: (stateId: string) => StateGroup | undefined;
  /** Tasks que o banco achou pela descricao. Nulo enquanto nao ha resposta. */
  textHits?: ReadonlySet<string> | null;
};

export const isOpenGroup = (group: StateGroup | undefined) => group !== "completed" && group !== "cancelled";

function matchesText(task: FilterableTask, q: string, context: FilterContext) {
  const ref = parseTaskRef(q);
  if (ref) return ref.identifier === context.identifier && ref.sequence === task.sequence_id;
  return matchTitle(q, task.title) > 0 || Boolean(context.textHits?.has(task.id));
}

function matchesDue(task: FilterableTask, filters: TaskFilters, context: FilterContext) {
  const hasRange = Boolean(filters.dueFrom || filters.dueTo);
  if (filters.due.length === 0 && !hasRange) return true;

  const open = isOpenGroup(context.groupOfState(task.state_id));
  const bucket = dueBucket(task.due_date, context.today, open);
  const inList = filters.due.some((option) =>
    option === "week" ? bucket === "today" || bucket === "week" : option === bucket,
  );
  const inRange =
    hasRange &&
    task.due_date !== null &&
    (!filters.dueFrom || task.due_date >= filters.dueFrom) &&
    (!filters.dueTo || task.due_date <= filters.dueTo);
  return inList || inRange;
}

/** E entre os campos, OU dentro de cada campo: duas pessoas trazem as tasks de qualquer uma. */
export function matchesFilters(task: FilterableTask, filters: TaskFilters, context: FilterContext): boolean {
  if (filters.assignees.length > 0) {
    const none = filters.assignees.includes(NONE) && task.task_assignees.length === 0;
    if (!none && !task.task_assignees.some((row) => filters.assignees.includes(row.user_id))) return false;
  }
  if (filters.labels.length > 0) {
    const none = filters.labels.includes(NONE) && task.task_labels.length === 0;
    if (!none && !task.task_labels.some((row) => filters.labels.includes(row.label_id))) return false;
  }
  if (filters.priorities.length > 0 && !filters.priorities.includes(task.priority)) return false;
  if (filters.states.length > 0 || filters.stateGroups.length > 0) {
    const group = context.groupOfState(task.state_id);
    if (!filters.states.includes(task.state_id) && !(group && filters.stateGroups.includes(group))) return false;
  }
  if (!matchesDue(task, filters, context)) return false;
  return !filters.q || matchesText(task, filters.q, context);
}

type SortableTask = {
  sort_order: number;
  sequence_id: number;
  priority: Priority;
  due_date: string | null;
  created_at: string;
  updated_at: string;
};

/** Prazo: mais proximo primeiro, sem prazo por ultimo. Prioridade: mais alta primeiro. Datas: mais recente primeiro. */
export function compareBy(orderBy: OrderBy) {
  return (a: SortableTask, b: SortableTask): number => {
    let result = 0;
    if (orderBy === "due") {
      if (a.due_date !== b.due_date) {
        if (!a.due_date) return 1;
        if (!b.due_date) return -1;
        result = a.due_date < b.due_date ? -1 : 1;
      }
    } else if (orderBy === "priority") {
      result = PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority);
    } else if (orderBy === "created") {
      result = b.created_at.localeCompare(a.created_at);
    } else if (orderBy === "updated") {
      result = b.updated_at.localeCompare(a.updated_at);
    }
    return result || compareTasks(a, b);
  };
}
