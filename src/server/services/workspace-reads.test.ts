import { describe, expect, it } from "vitest";
import { emptyFilters } from "@/lib/tasks/filters";
import { buildTeamRows } from "@/lib/tasks/team";
import { addComment } from "./comments";
import { fakeDb } from "./fake-db";
import { registerMcpCall } from "./rate-limit";
import { projectsOverview, searchTasks, teamWorkload } from "./workspace-reads";

const workspaceId = "b0000000-0000-4000-a000-000000000001";
const projectId = "c0000000-0000-4000-a000-000000000001";
const taskId = "e0000000-0000-4000-a000-000000000001";
const ana = "a0000000-0000-4000-a000-000000000001";
const today = "2026-11-05";

const task = (seq: number, fields: Record<string, unknown> = {}) => ({
  id: `e0000000-0000-4000-a000-${String(seq).padStart(12, "0")}`,
  project_id: projectId,
  sequence_id: seq,
  parent_id: null,
  title: `Task ${seq}`,
  state_id: "s",
  priority: "none",
  due_date: null,
  sort_order: seq,
  completed_at: null,
  created_at: "",
  updated_at: "",
  projects: { identifier: "WEB", archived_at: null, workspace_id: workspaceId },
  states: { name: "A fazer", group: "unstarted" },
  task_assignees: [],
  task_labels: [],
  ...fields,
});

describe("searchTasks", () => {
  const atrasada = task(1, {
    due_date: "2026-11-01",
    task_assignees: [{ user_id: ana, profiles: { full_name: "Ana", email: "a@x" } }],
  });
  const concluida = task(2, {
    due_date: "2026-11-01",
    task_assignees: [{ user_id: ana, profiles: { full_name: "Ana", email: "a@x" } }],
    states: { name: "Concluída", group: "completed" },
  });
  const deOutra = task(3, { due_date: "2026-11-01" });
  const semPrazo = task(4, { task_assignees: [{ user_id: ana, profiles: null }] });

  it("usa a regra da web: concluida nao esta atrasada, e so as da pessoa", async () => {
    const { db } = fakeDb([{ data: [atrasada, concluida, deOutra, semPrazo] }]);
    const result = await searchTasks(db, {
      workspaceId,
      today,
      filters: { ...emptyFilters, assignees: [ana], due: ["overdue"] },
    });
    expect(result).toMatchObject({ ok: true, data: { truncated: false } });
    if (result.ok) {
      expect(result.data.tasks.map((found) => found.identifier)).toEqual(["WEB-1"]);
      expect(result.data.tasks[0]).toMatchObject({ assignees: ["Ana"], state: "A fazer", dueDate: "2026-11-01" });
    }
  });

  it("texto vale pelo titulo e pela descricao, como no board", async () => {
    const pelaDescricao = task(5, { title: "Outro assunto" });
    const { db, from } = fakeDb([{ data: [task(6, { title: "Corrigir login" }), pelaDescricao] }, { data: [{ id: pelaDescricao.id }] }]);
    const result = await searchTasks(db, { workspaceId, today, filters: { ...emptyFilters, q: "login" } });
    expect(from).toHaveBeenCalledTimes(2);
    if (result.ok) expect(result.data.tasks.map((found) => found.identifier)).toEqual(["WEB-5", "WEB-6"]);
  });

  it("numero da task nao vai a busca de texto", async () => {
    const { db, from } = fakeDb([{ data: [task(7), task(8)] }]);
    const result = await searchTasks(db, { workspaceId, today, filters: { ...emptyFilters, q: "web-8" } });
    expect(from).toHaveBeenCalledTimes(1);
    if (result.ok) expect(result.data.tasks.map((found) => found.identifier)).toEqual(["WEB-8"]);
  });

  it("falha do banco nao vira lista vazia", async () => {
    const { db } = fakeDb([{ error: { code: "XX000" } }]);
    expect(await searchTasks(db, { workspaceId, today, filters: emptyFilters })).toEqual({ ok: false, error: "failed" });
  });
});

describe("teamWorkload", () => {
  const projects = { data: [{ id: projectId, identifier: "WEB", name: "Site", color: null }] };
  const states = {
    data: [{ project_id: projectId, name: "A fazer", group: "unstarted", sort_order: 1, color: null }],
  };
  const people = { data: [{ user_id: ana, profiles: { full_name: "Ana", email: "a@x" } }] };

  it("bate com a conta da tela Equipe", async () => {
    const tasks = [
      { id: "1", project_id: projectId, due_date: "2026-11-01", task_assignees: [{ user_id: ana }], states: { name: "A fazer", group: "unstarted" } },
      { id: "2", project_id: projectId, due_date: "2026-11-08", task_assignees: [{ user_id: ana }], states: { name: "A fazer", group: "unstarted" } },
      { id: "3", project_id: projectId, due_date: null, task_assignees: [], states: { name: "A fazer", group: "unstarted" } },
      { id: "4", project_id: projectId, due_date: "2026-11-01", task_assignees: [{ user_id: ana }], states: { name: "Concluída", group: "completed" } },
    ];
    const { db } = fakeDb([{ data: tasks }, states, people, projects]);
    const result = await teamWorkload(db, { workspaceId, today });
    const screen = buildTeamRows(tasks as never, {
      people: [{ userId: ana, name: "Ana" }],
      noneLabel: "Sem responsável",
      selected: [],
      today,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.totalOpen).toBe(screen.totalOpen);
    expect(result.data.rows.map(({ name, open, overdue, dueSoon }) => ({ name, open, overdue, dueSoon }))).toEqual(
      screen.rows.map(({ name, open, overdue, dueSoon }) => ({ name, open, overdue, dueSoon })),
    );
    expect(result.data.rows[0]).toMatchObject({ byState: { "A fazer": 2 }, doneLast7Days: 1 });
  });

  it("com projeto, ignora tasks dos outros", async () => {
    const other = "c0000000-0000-4000-a000-000000000002";
    const tasks = [
      { id: "1", project_id: other, due_date: null, task_assignees: [{ user_id: ana }], states: { name: "A fazer", group: "unstarted" } },
    ];
    const { db } = fakeDb([{ data: tasks }, states, people, projects]);
    const result = await teamWorkload(db, { workspaceId, projectId, today });
    if (result.ok) expect(result.data.totalOpen).toBe(0);
  });
});

describe("projectsOverview", () => {
  it("conta as abertas por projeto", async () => {
    const { db } = fakeDb([
      { data: [{ id: projectId, identifier: "WEB", name: "Site", color: null }] },
      { data: [{ project_id: projectId }, { project_id: projectId }] },
    ]);
    expect(await projectsOverview(db, { workspaceId })).toEqual({
      ok: true,
      data: [{ identifier: "WEB", name: "Site", openTasks: 2 }],
    });
  });
});

describe("addComment", () => {
  it("nao passa o autor: quem preenche e o banco", async () => {
    const { db, calls } = fakeDb([{ data: { archived_at: null } }, { data: null }]);
    expect(await addComment(db, { taskId, bodyMd: " Oi " })).toMatchObject({ ok: true });
    expect(calls.find((call) => call.method === "insert")?.args[0]).toEqual({ id: expect.any(String), task_id: taskId, body_md: "Oi" });
  });

  it("recusa vazio, task arquivada e leitor", async () => {
    const empty = fakeDb([]);
    expect(await addComment(empty.db, { taskId, bodyMd: "   " })).toEqual({ ok: false, error: "invalid" });
    expect(empty.from).not.toHaveBeenCalled();

    const archived = fakeDb([{ data: { archived_at: "2026-11-01" } }]);
    expect(await addComment(archived.db, { taskId, bodyMd: "x" })).toEqual({ ok: false, error: "conflict" });

    const viewer = fakeDb([{ data: { archived_at: null } }, { error: { code: "42501" } }]);
    expect(await addComment(viewer.db, { taskId, bodyMd: "x" })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("registerMcpCall", () => {
  it("libera, limita com a espera do banco e nega em falha", async () => {
    expect(await registerMcpCall(fakeDb([{ data: null }]).db)).toEqual({ allowed: true });
    expect(await registerMcpCall(fakeDb([{ error: { code: "MR429", hint: "17" } as never }]).db)).toEqual({
      allowed: false,
      reason: "limit",
      retryAfterSeconds: 17,
    });
    expect(await registerMcpCall(fakeDb([{ error: { code: "XX000" } }]).db)).toEqual({ allowed: false, reason: "failed" });
  });

  it("recusa da RLS e o segundo fator", async () => {
    expect(await registerMcpCall(fakeDb([{ error: { code: "42501" } }]).db)).toEqual({ allowed: false, reason: "mfa" });
  });
});
