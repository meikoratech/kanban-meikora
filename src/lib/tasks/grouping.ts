import { dueBucket, type DueBucket } from "@/lib/dates";
import { t } from "@/lib/strings-pt";
import { ALL_LANE, ANY_COLUMN, cardKey, cellKey, type Columns } from "./columns";
import { isOpenGroup, NONE, PRIORITIES, type Priority, type TaskQuery, type StateGroup } from "./filters";

export type GroupState = { id: string; name: string; group: StateGroup; color: string | null };
export type GroupLabel = { id: string; name: string; color: string | null };
export type GroupPerson = { userId: string; name: string; hasAccess: boolean };
export type GroupTask = {
  id: string;
  state_id: string;
  priority: Priority;
  due_date: string | null;
  task_assignees: { user_id: string }[];
  task_labels: { label_id: string }[];
};

/** O que uma task criada pelo "+" da raia ja nasce com. */
export type LanePreset = { assigneeId?: string; priority?: Priority; labelId?: string; dueDate?: string };

export type Lane = { key: string; label: string; color?: string | null; preset: LanePreset };
export type Column = { key: string; label: string; color: string | null; stateId: string | null };
export type GroupModel = {
  lanes: Lane[];
  columns: Column[];
  cells: Columns;
  /** As colunas sao os estados do projeto: faz sentido falar em ordem manual. */
  columnsAreStates: boolean;
  /** Raias de prazo sao faixas de data, e arrastar nao tem um valor para gravar. */
  lockLane: boolean;
};

const DUE_ORDER: DueBucket[] = ["overdue", "today", "week", "later", "none"];

function buildLanes(
  query: TaskQuery,
  args: { people: GroupPerson[]; labels: GroupLabel[]; tasks: GroupTask[]; currentUserId: string; today: string },
  dueOf: (task: GroupTask) => DueBucket,
): Lane[] {
  const { filters, display } = query;
  const { people, labels, tasks, currentUserId, today } = args;

  if (display.groupBy === "assignee") {
    const used = new Set(tasks.flatMap((task) => task.task_assignees.map((row) => row.user_id)));
    const lanes: Lane[] = people
      .filter((person) => person.hasAccess || used.has(person.userId))
      .sort((a, b) => Number(b.userId === currentUserId) - Number(a.userId === currentUserId))
      .map((person) => ({ key: person.userId, label: person.name, preset: { assigneeId: person.userId } }));
    lanes.push({ key: NONE, label: t.filters.noAssignee, preset: {} });
    return filters.assignees.length ? lanes.filter((lane) => filters.assignees.includes(lane.key)) : lanes;
  }
  if (display.groupBy === "label") {
    const lanes: Lane[] = labels.map((label) => ({
      key: label.id,
      label: label.name,
      color: label.color,
      preset: { labelId: label.id },
    }));
    lanes.push({ key: NONE, label: t.filters.noLabel, preset: {} });
    return filters.labels.length ? lanes.filter((lane) => filters.labels.includes(lane.key)) : lanes;
  }
  if (display.groupBy === "priority") {
    const lanes: Lane[] = PRIORITIES.map((priority) => ({
      key: priority,
      label: t.tasks.priorities[priority],
      preset: { priority },
    }));
    return filters.priorities.length ? lanes.filter((lane) => filters.priorities.includes(lane.key as Priority)) : lanes;
  }
  if (display.groupBy === "due") {
    const present = new Set(tasks.map(dueOf));
    const filtered = filters.due.length > 0 || Boolean(filters.dueFrom || filters.dueTo);
    const keys: DueBucket[] = [...DUE_ORDER, "past"];
    return keys
      .filter((key) => present.has(key) || (!filtered && key !== "past"))
      .map((key) => ({ key, label: t.filters.dueBuckets[key], preset: key === "today" ? { dueDate: today } : {} }));
  }
  return [{ key: ALL_LANE, label: "", preset: {} }];
}

function lanesOfTask(task: GroupTask, query: TaskQuery, dueOf: (task: GroupTask) => DueBucket): string[] {
  switch (query.display.groupBy) {
    case "assignee":
      return task.task_assignees.length ? task.task_assignees.map((row) => row.user_id) : [NONE];
    case "label":
      return task.task_labels.length ? task.task_labels.map((row) => row.label_id) : [NONE];
    case "priority":
      return [task.priority];
    case "due":
      return [dueOf(task)];
    default:
      return [ALL_LANE];
  }
}

/** Os estados que os filtros deixam aparecer. */
export function visibleStates<T extends GroupState>(states: T[], query: TaskQuery): T[] {
  const { states: ids, stateGroups } = query.filters;
  if (ids.length === 0 && stateGroups.length === 0) return states;
  return states.filter((state) => ids.includes(state.id) || stateGroups.includes(state.group));
}

/** Monta raias, colunas e celulas. `tasks` chega filtrada e na ordem da tela. */
export function buildGroups(
  tasks: GroupTask[],
  args: {
    query: TaskQuery;
    states: GroupState[];
    labels: GroupLabel[];
    people: GroupPerson[];
    currentUserId: string;
    today: string;
  },
): GroupModel {
  const { query, states, today } = args;
  const { layout, groupBy } = query.display;
  const groupOf = new Map(states.map((state) => [state.id, state.group]));
  const dueOf = (task: GroupTask) => dueBucket(task.due_date, today, isOpenGroup(groupOf.get(task.state_id)));

  const columnsAreStates = layout === "board" || groupBy === "state";
  const columns: Column[] = columnsAreStates
    ? visibleStates(states, query).map((state) => ({
        key: state.id,
        label: state.name,
        color: state.color,
        stateId: state.id,
      }))
    : [{ key: ANY_COLUMN, label: "", color: null, stateId: null }];

  const lanes = buildLanes(query, { ...args, tasks }, dueOf);
  const cells: Columns = {};
  for (const lane of lanes) for (const column of columns) cells[cellKey(lane.key, column.key)] = [];

  for (const task of tasks) {
    const column = columnsAreStates ? task.state_id : ANY_COLUMN;
    for (const lane of lanesOfTask(task, query, dueOf)) {
      cells[cellKey(lane, column)]?.push(cardKey(lane, task.id));
    }
  }

  return { lanes, columns, cells, columnsAreStates, lockLane: groupBy === "due" };
}
