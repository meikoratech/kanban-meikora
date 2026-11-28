import { describe, expect, it } from "vitest";
import {
  compareBy,
  emptyFilters,
  hasActiveFilters,
  matchesFilters,
  parseTaskQuery,
  serializeTaskQuery,
  taskFiltersSchema,
  type FilterableTask,
  type TaskFilters,
} from "./filters";

const ana = "a0000000-0000-4000-a000-000000000001";
const bia = "a0000000-0000-4000-a000-000000000002";
const cris = "a0000000-0000-4000-a000-000000000003";
const label = "b0000000-0000-4000-a000-000000000001";
const open = "c0000000-0000-4000-a000-000000000001";
const done = "c0000000-0000-4000-a000-000000000002";

const task = (fields: Partial<FilterableTask>): FilterableTask => ({
  id: "t",
  title: "Revisar relatório",
  sequence_id: 12,
  state_id: open,
  priority: "none",
  due_date: null,
  task_assignees: [],
  task_labels: [],
  ...fields,
});
const context = {
  today: "2026-11-05",
  identifier: "WEB",
  groupOfState: (id: string) => (id === done ? ("completed" as const) : ("started" as const)),
};
const match = (item: FilterableTask, filters: Partial<TaskFilters>, extra = {}) =>
  matchesFilters(item, { ...emptyFilters, ...filters }, { ...context, ...extra });

describe("URL", () => {
  it("ida e volta mantem a visao", () => {
    const search = `view=list&group=assignee&sort=due&assignee=${ana},${bia}&priority=high,urgent&q=relatorio`;
    expect(serializeTaskQuery(parseTaskQuery(new URLSearchParams(search)))).toBe(new URLSearchParams(search).toString());
  });

  it("a mesma visao gera sempre o mesmo texto, em qualquer ordem", () => {
    const a = parseTaskQuery(new URLSearchParams(`assignee=${bia},${ana}&priority=urgent,high`));
    const b = parseTaskQuery(new URLSearchParams(`priority=high,urgent&assignee=${ana}&assignee=${bia}&assignee=${ana}`));
    expect(serializeTaskQuery(a)).toBe(serializeTaskQuery(b));
  });

  it("valor invalido e ignorado", () => {
    const { filters, display } = parseTaskQuery(
      new URLSearchParams("assignee=me,xyz&priority=altissima&due=ontem&dueFrom=amanha&group=foo&sort=bar&view=baz"),
    );
    expect(filters).toEqual(emptyFilters);
    expect(display).toEqual({ layout: "board", groupBy: "state", orderBy: "manual" });
  });

  it("sem filtros, a URL fica limpa", () => {
    expect(serializeTaskQuery(parseTaskQuery(new URLSearchParams("")))).toBe("");
    expect(hasActiveFilters(emptyFilters)).toBe(false);
    expect(hasActiveFilters({ ...emptyFilters, q: "x" })).toBe(true);
  });

  it("o formato salvo em saved_views e o mesmo da URL", () => {
    const { filters } = parseTaskQuery(new URLSearchParams(`assignee=${ana},none&dueFrom=2026-11-01`));
    expect(taskFiltersSchema.parse(JSON.parse(JSON.stringify(filters)))).toEqual(filters);
  });
});

describe("matchesFilters", () => {
  it("duas pessoas trazem as tasks de qualquer uma delas", () => {
    const filters = { assignees: [ana, bia] };
    expect(match(task({ task_assignees: [{ user_id: ana }] }), filters)).toBe(true);
    expect(match(task({ task_assignees: [{ user_id: bia }, { user_id: cris }] }), filters)).toBe(true);
    expect(match(task({ task_assignees: [{ user_id: cris }] }), filters)).toBe(false);
    expect(match(task({}), filters)).toBe(false);
  });

  it("sem responsavel", () => {
    expect(match(task({}), { assignees: ["none"] })).toBe(true);
    expect(match(task({ task_assignees: [{ user_id: ana }] }), { assignees: ["none"] })).toBe(false);
    expect(match(task({ task_assignees: [{ user_id: ana }] }), { assignees: ["none", ana] })).toBe(true);
  });

  it("campos diferentes se somam", () => {
    const item = task({ task_assignees: [{ user_id: ana }], priority: "high" });
    expect(match(item, { assignees: [ana], priorities: ["high"] })).toBe(true);
    expect(match(item, { assignees: [ana], priorities: ["low"] })).toBe(false);
  });

  it("label, estado e grupo de estado", () => {
    expect(match(task({ task_labels: [{ label_id: label }] }), { labels: [label] })).toBe(true);
    expect(match(task({}), { labels: [label] })).toBe(false);
    expect(match(task({}), { labels: ["none"] })).toBe(true);
    expect(match(task({ state_id: done }), { states: [done] })).toBe(true);
    expect(match(task({}), { states: [done] })).toBe(false);
    expect(match(task({ state_id: done }), { stateGroups: ["completed"] })).toBe(true);
    expect(match(task({}), { stateGroups: ["completed"], states: [open] })).toBe(true);
  });

  it("prazo", () => {
    const past = task({ due_date: "2026-11-01" });
    expect(match(past, { due: ["overdue"] })).toBe(true);
    expect(match(task({ due_date: "2026-11-01", state_id: done }), { due: ["overdue"] })).toBe(false);
    expect(match(task({ due_date: "2026-11-05" }), { due: ["today"] })).toBe(true);
    expect(match(task({ due_date: "2026-11-05" }), { due: ["week"] })).toBe(true);
    expect(match(task({ due_date: "2026-11-08" }), { due: ["week"] })).toBe(true);
    expect(match(task({ due_date: "2026-11-09" }), { due: ["week"] })).toBe(false);
    expect(match(task({}), { due: ["none"] })).toBe(true);
  });

  it("intervalo de prazo inclui as pontas e ignora sem prazo", () => {
    const range = { dueFrom: "2026-11-01", dueTo: "2026-11-10" };
    expect(match(task({ due_date: "2026-11-01" }), range)).toBe(true);
    expect(match(task({ due_date: "2026-11-10" }), range)).toBe(true);
    expect(match(task({ due_date: "2026-11-11" }), range)).toBe(false);
    expect(match(task({}), range)).toBe(false);
    expect(match(task({ due_date: "2026-12-01" }), { dueFrom: "2026-11-01" })).toBe(true);
  });

  it("texto: titulo com erro de digitacao, numero e descricao", () => {
    expect(match(task({}), { q: "relatorio" })).toBe(true);
    expect(match(task({}), { q: "relatoro" })).toBe(true);
    expect(match(task({}), { q: "orcamento" })).toBe(false);
    expect(match(task({}), { q: "web-12" })).toBe(true);
    expect(match(task({}), { q: "web-13" })).toBe(false);
    expect(match(task({ id: "x" }), { q: "orcamento" }, { textHits: new Set(["x"]) })).toBe(true);
  });
});

describe("compareBy", () => {
  const item = (fields: object) => ({
    sort_order: 1,
    sequence_id: 1,
    priority: "none" as const,
    due_date: null,
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
    ...fields,
  });
  it("prazo: mais proximo primeiro, sem prazo por ultimo", () => {
    const sorted = [item({ sequence_id: 1 }), item({ sequence_id: 2, due_date: "2026-11-09" }), item({ sequence_id: 3, due_date: "2026-11-01" })].sort(compareBy("due"));
    expect(sorted.map((row) => row.sequence_id)).toEqual([3, 2, 1]);
  });
  it("prioridade: mais alta primeiro", () => {
    const sorted = [item({ sequence_id: 1, priority: "low" }), item({ sequence_id: 2, priority: "urgent" })].sort(compareBy("priority"));
    expect(sorted[0].sequence_id).toBe(2);
  });
  it("datas: mais recente primeiro; empate decide pela ordem manual", () => {
    const sorted = [item({ sequence_id: 1, created_at: "2026-01-01" }), item({ sequence_id: 2, created_at: "2026-02-01" })].sort(compareBy("created"));
    expect(sorted[0].sequence_id).toBe(2);
    const tied = [item({ sort_order: 2, sequence_id: 1 }), item({ sort_order: 1, sequence_id: 2 })].sort(compareBy("updated"));
    expect(tied[0].sequence_id).toBe(2);
  });
});
