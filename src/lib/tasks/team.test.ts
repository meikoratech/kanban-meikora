import { describe, expect, it } from "vitest";
import { buildTeamColumns, buildTeamRows, DONE_COLUMN, parseTeamQuery, serializeTeamQuery, type TeamTask } from "./team";

const started = { name: "Em andamento", group: "started" as const };
const review = { name: "Em revisão", group: "started" as const };
const done = { name: "Concluída", group: "completed" as const };
const people = [{ userId: "ana", name: "Ana" }, { userId: "bia", name: "Bia" }];

const task = (id: string, fields: Partial<TeamTask> = {}): TeamTask => ({
  id,
  project_id: "p1",
  due_date: null,
  task_assignees: [],
  states: started,
  ...fields,
});
const build = (tasks: TeamTask[], selected: string[] = []) =>
  buildTeamRows(tasks, { people, noneLabel: "Sem responsável", selected, today: "2026-11-05" });
const row = (result: ReturnType<typeof build>, key: string) => result.rows.find((item) => item.key === key)!;

describe("buildTeamRows", () => {
  it("conta abertas, atrasadas e vencendo em 7 dias", () => {
    const result = build([
      task("t1", { task_assignees: [{ user_id: "ana" }], due_date: "2026-11-01" }),
      task("t2", { task_assignees: [{ user_id: "ana" }], due_date: "2026-11-05" }),
      task("t3", { task_assignees: [{ user_id: "ana" }], due_date: "2026-11-12" }),
      task("t4", { task_assignees: [{ user_id: "ana" }], due_date: "2026-11-13" }),
    ]);
    expect(row(result, "ana")).toMatchObject({ open: 4, overdue: 1, dueSoon: 2 });
  });

  it("dois responsaveis: conta para cada um, e uma vez no total", () => {
    const result = build([task("t1", { task_assignees: [{ user_id: "ana" }, { user_id: "bia" }] })]);
    expect(row(result, "ana").open).toBe(1);
    expect(row(result, "bia").open).toBe(1);
    expect(result.totalOpen).toBe(1);
  });

  it("sem responsavel tem linha propria", () => {
    expect(row(build([task("t1")]), "none").open).toBe(1);
  });

  it("concluida vai para a coluna propria e nao conta como aberta nem atrasada", () => {
    const result = build([task("t1", { task_assignees: [{ user_id: "ana" }], states: done, due_date: "2026-11-01" })]);
    expect(row(result, "ana")).toMatchObject({ open: 0, overdue: 0 });
    expect(row(result, "ana").cells[DONE_COLUMN]).toHaveLength(1);
    expect(result.totalOpen).toBe(0);
  });

  it("estados de mesmo grupo ficam em colunas separadas, como no board", () => {
    const result = build([task("t1", { states: review }), task("t2")]);
    expect(row(result, "none").cells["started:Em revisão"]).toHaveLength(1);
    expect(row(result, "none").cells["started:Em andamento"]).toHaveLength(1);
  });

  it("filtro de pessoa: so as linhas pedidas, e o total acompanha", () => {
    const result = build([task("t1", { task_assignees: [{ user_id: "ana" }] }), task("t2", { task_assignees: [{ user_id: "bia" }] }), task("t3")], ["ana", "bia"]);
    expect(result.rows.map((item) => item.key)).toEqual(["ana", "bia"]);
    expect(result.totalOpen).toBe(2);
  });

  it("toda pessoa aparece, mesmo sem task", () => {
    expect(build([]).rows.map((item) => item.key)).toEqual(["ana", "bia", "none"]);
  });
});

describe("buildTeamColumns", () => {
  const state = (project_id: string, name: string, group: "backlog" | "unstarted" | "started" | "completed" | "cancelled", sort_order: number) => ({
    project_id,
    name,
    group,
    sort_order,
    color: null,
  });
  it("junta estados iguais de projetos diferentes, na ordem de trabalho, sem encerrados", () => {
    const columns = buildTeamColumns(
      [
        state("p1", "Em revisão", "started", 4),
        state("p1", "A fazer", "unstarted", 2),
        state("p2", "A fazer", "unstarted", 1),
        state("p1", "Backlog", "backlog", 1),
        state("p1", "Concluída", "completed", 5),
        state("p1", "Cancelada", "cancelled", 6),
        state("p3", "Fora", "started", 1),
      ],
      new Set(["p1", "p2"]),
    );
    expect(columns.map((column) => column.name)).toEqual(["Backlog", "A fazer", "Em revisão"]);
  });
});

describe("URL da Equipe", () => {
  it("ida e volta", () => {
    const query = parseTeamQuery(new URLSearchParams("person=b,a&project=WEB&view=list"));
    expect(query).toEqual({ people: ["a", "b"], projects: ["WEB"], view: "list" });
    expect(serializeTeamQuery(query)).toBe("view=list&project=WEB&person=a%2Cb");
  });
});
