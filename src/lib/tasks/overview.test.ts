import { describe, expect, it } from "vitest";
import { buildProjectStats, sumStats, type OverviewInput } from "./overview";

const task = (over: Partial<OverviewInput> & { group?: OverviewInput["states"]["group"] }): OverviewInput => ({
  project_id: "p1",
  due_date: null,
  completed_at: null,
  updated_at: "2026-11-01T10:00:00Z",
  task_assignees: [],
  ...over,
  states: { group: over.group ?? "unstarted" },
});

describe("visao geral dos projetos", () => {
  const today = "2026-11-09";
  const stats = buildProjectStats(
    [
      task({ group: "completed", due_date: "2026-11-01", updated_at: "2026-11-08T12:00:00Z" }),
      task({ group: "started", due_date: "2026-11-05", task_assignees: [{ user_id: "a" }] }),
      task({ group: "unstarted", due_date: "2026-11-12", task_assignees: [{ user_id: "a" }, { user_id: "b" }] }),
      task({ group: "backlog", due_date: "2026-12-30" }),
      task({ group: "cancelled", due_date: "2026-11-01", task_assignees: [{ user_id: "c" }] }),
      task({ project_id: "p2", group: "completed" }),
    ],
    today,
  );

  it("conta o progresso sem as canceladas", () => {
    const p1 = stats.get("p1")!;
    expect(p1.total).toBe(4);
    expect(p1.byGroup).toEqual({ backlog: 1, unstarted: 1, started: 1, completed: 1 });
  });
  it("atrasada e a vencer so entre as abertas", () => {
    const p1 = stats.get("p1")!;
    expect(p1.overdue).toBe(1);
    expect(p1.dueSoon).toBe(1);
  });
  it("pessoas so de tasks abertas, sem repetir", () => {
    expect(stats.get("p1")!.people.sort()).toEqual(["a", "b"]);
    expect(stats.get("p2")!.people).toEqual([]);
  });
  it("ultima atualizacao e a mais recente", () => {
    expect(stats.get("p1")!.lastUpdate).toBe("2026-11-08T12:00:00Z");
  });
  it("soma o total do workspace", () => {
    expect(sumStats(stats.values())).toEqual({ open: 3, started: 1, overdue: 1 });
  });
});
