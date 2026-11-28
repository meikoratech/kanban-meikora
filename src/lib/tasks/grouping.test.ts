import { describe, expect, it } from "vitest";
import { emptyFilters, defaultDisplay, type TaskDisplay, type TaskFilters } from "./filters";
import { buildGroups, type GroupTask } from "./grouping";

const s1 = { id: "s1", name: "A fazer", group: "unstarted" as const, color: null };
const s2 = { id: "s2", name: "Feita", group: "completed" as const, color: null };
const ana = { userId: "ana", name: "Ana", hasAccess: true };
const bia = { userId: "bia", name: "Bia", hasAccess: true };
const leo = { userId: "leo", name: "Leo", hasAccess: false };

const task = (id: string, fields: Partial<GroupTask> = {}): GroupTask => ({
  id,
  state_id: "s1",
  priority: "none",
  due_date: null,
  task_assignees: [],
  task_labels: [],
  ...fields,
});
const build = (tasks: GroupTask[], display: Partial<TaskDisplay>, filters: Partial<TaskFilters> = {}) =>
  buildGroups(tasks, {
    query: { filters: { ...emptyFilters, ...filters }, display: { ...defaultDisplay, ...display } },
    states: [s1, s2],
    labels: [{ id: "l1", name: "Bug", color: null }],
    people: [ana, bia, leo],
    currentUserId: "bia",
    today: "2026-11-05",
  });

describe("buildGroups", () => {
  it("padrao: uma raia so e colunas por estado", () => {
    const model = build([task("t1")], {});
    expect(model.lanes.map((lane) => lane.key)).toEqual(["all"]);
    expect(model.cells["all:s1"]).toEqual(["all:t1"]);
    expect(model.columnsAreStates).toBe(true);
  });

  it("raias por pessoa: a propria primeiro, sem quem nao tem acesso, e Sem responsavel", () => {
    const model = build([], { groupBy: "assignee" });
    expect(model.lanes.map((lane) => lane.key)).toEqual(["bia", "ana", "none"]);
    expect(model.lanes[0].preset).toEqual({ assigneeId: "bia" });
  });

  it("task com dois responsaveis aparece nas duas raias, com ids diferentes", () => {
    const model = build([task("t1", { task_assignees: [{ user_id: "ana" }, { user_id: "bia" }] })], { groupBy: "assignee" });
    expect(model.cells["ana:s1"]).toEqual(["ana:t1"]);
    expect(model.cells["bia:s1"]).toEqual(["bia:t1"]);
  });

  it("filtro por pessoa limita as raias", () => {
    const model = build([task("t1", { task_assignees: [{ user_id: "ana" }, { user_id: "bia" }] })], { groupBy: "assignee" }, { assignees: ["ana"] });
    expect(model.lanes.map((lane) => lane.key)).toEqual(["ana"]);
  });

  it("filtro de estado limita as colunas", () => {
    expect(build([], {}, { states: ["s2"] }).columns.map((column) => column.key)).toEqual(["s2"]);
    expect(build([], {}, { stateGroups: ["unstarted"] }).columns.map((column) => column.key)).toEqual(["s1"]);
  });

  it("lista por prioridade: uma celula por raia, sem colunas de estado", () => {
    const model = build([task("t1", { priority: "high" })], { layout: "list", groupBy: "priority" });
    expect(model.columnsAreStates).toBe(false);
    expect(model.cells["high:any"]).toEqual(["high:t1"]);
    expect(model.lanes.find((lane) => lane.key === "high")?.preset).toEqual({ priority: "high" });
  });

  it("lista sem agrupar: um grupo so", () => {
    const model = build([task("t1"), task("t2", { state_id: "s2" })], { layout: "list", groupBy: "none" });
    expect(model.cells).toEqual({ "all:any": ["all:t1", "all:t2"] });
  });

  it("board sem agrupar: colunas de estado", () => {
    expect(build([], { groupBy: "none" }).columnsAreStates).toBe(true);
  });

  it("raia de prazo trava o arrasto e encerrada com data antiga fica a parte", () => {
    const model = build(
      [task("t1", { due_date: "2026-11-01" }), task("t2", { due_date: "2026-11-01", state_id: "s2" })],
      { groupBy: "due" },
    );
    expect(model.lockLane).toBe(true);
    expect(model.cells["overdue:s1"]).toEqual(["overdue:t1"]);
    expect(model.cells["past:s2"]).toEqual(["past:t2"]);
    expect(model.lanes.find((lane) => lane.key === "today")?.preset).toEqual({ dueDate: "2026-11-05" });
  });

  it("labels: sem label vira raia propria", () => {
    const model = build([task("t1"), task("t2", { task_labels: [{ label_id: "l1" }] })], { groupBy: "label" });
    expect(model.cells["none:s1"]).toEqual(["none:t1"]);
    expect(model.cells["l1:s1"]).toEqual(["l1:t2"]);
  });
});
