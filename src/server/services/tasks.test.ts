import { describe, expect, it } from "vitest";
import { argsOf, fakeDb } from "./fake-db";
import {
  archiveTask,
  changeTask,
  createTask,
  createTasks,
  moveTask,
  reassignTask,
  setTaskAssignee,
  swapTaskLabel,
  unarchiveTask,
  updateTask,
} from "./tasks";

const projectId = "c0000000-0000-4000-a000-000000000001";
const taskId = "e0000000-0000-4000-a000-000000000001";
const prevId = "e0000000-0000-4000-a000-000000000002";
const nextId = "e0000000-0000-4000-a000-000000000003";
const stateId = "d0000000-0000-4000-a000-000000000001";
const otherState = "d0000000-0000-4000-a000-000000000002";

const row = (id: string, state: string, sort: number) => ({
  id,
  project_id: projectId,
  state_id: state,
  sort_order: sort,
  archived_at: null,
});

describe("createTask", () => {
  it("usa o estado padrao e entra no fim da coluna", async () => {
    const { db, calls } = fakeDb([
      { data: { id: stateId } },
      { data: { sort_order: 1000 } },
      { data: [{ id: taskId, sequence_id: 7 }] },
    ]);
    const result = await createTask(db, { projectId, title: "  Nova " });
    expect(result).toEqual({ ok: true, data: { id: taskId, sequenceId: 7 } });
    expect(argsOf(calls, "insert")?.[0]).toMatchObject([
      {
        project_id: projectId,
        title: "Nova",
        state_id: stateId,
        sort_order: 1000 + 65535,
      },
    ]);
  });

  it("ja nasce com prioridade, descricao e responsaveis, sem repetir pessoa", async () => {
    const ana = "a0000000-0000-4000-a000-0000000000a1";
    const bia = "a0000000-0000-4000-a000-0000000000b2";
    const { db, calls } = fakeDb([
      { data: { sort_order: null } },
      { data: [{ id: taskId, sequence_id: 8 }] },
      { data: null },
    ]);
    const result = await createTask(db, {
      projectId,
      title: "Bug no checkout",
      stateId,
      priority: "urgent",
      descriptionMd: "Erro 500 ao finalizar",
      assigneeIds: [ana, bia],
      assigneeId: ana,
    });
    expect(result).toEqual({ ok: true, data: { id: taskId, sequenceId: 8 } });
    const inserts = calls.filter((call) => call.method === "insert").map((call) => call.args[0]);
    expect(inserts[0]).toMatchObject([{ title: "Bug no checkout", priority: "urgent", description_md: "Erro 500 ao finalizar" }]);
    expect(inserts[1]).toEqual([
      { task_id: taskId, user_id: ana },
      { task_id: taskId, user_id: bia },
    ]);
  });

  it("recusa titulo vazio e longo sem chamar o banco", async () => {
    const { db, from } = fakeDb([]);
    expect(await createTask(db, { projectId, title: "   " })).toEqual({ ok: false, error: "invalid" });
    expect(await createTask(db, { projectId, title: "x".repeat(301) })).toEqual({ ok: false, error: "invalid" });
    expect(await createTask(db, { projectId: "1", title: "ok" })).toEqual({ ok: false, error: "invalid" });
    expect(from).not.toHaveBeenCalled();
  });

  it("traduz a recusa da RLS", async () => {
    const { db } = fakeDb([{ data: null }, { error: { code: "42501" } }]);
    expect(await createTask(db, { projectId, title: "x", stateId })).toEqual({ ok: false, error: "forbidden" });
  });

  it("traduz a sub-task de sub-task recusada pelo trigger", async () => {
    const { db } = fakeDb([{ data: null }, { error: { code: "23514" } }]);
    expect(await createTask(db, { projectId, title: "x", stateId, parentId: taskId })).toEqual({ ok: false, error: "invalid" });
  });
});

describe("updateTask", () => {
  it("manda so os campos informados", async () => {
    const { db, calls } = fakeDb([{ data: [{ id: taskId }] }]);
    expect(await updateTask(db, { taskId, title: " Novo ", dueDate: null })).toEqual({ ok: true });
    expect(argsOf(calls, "update")?.[0]).toEqual({ title: "Novo", due_date: null });
  });

  it("recusa entrada sem nada para alterar, data invalida e campo fora da lista", async () => {
    const { db, from } = fakeDb([]);
    expect(await updateTask(db, { taskId })).toEqual({ ok: false, error: "invalid" });
    expect(await updateTask(db, { taskId, dueDate: "05/11/2026" })).toEqual({ ok: false, error: "invalid" });
    // O que o campo de data gera no meio da digitacao do ano.
    expect(await updateTask(db, { taskId, dueDate: "0002-12-25" })).toEqual({ ok: false, error: "invalid" });
    expect(await updateTask(db, { taskId, priority: "altissima" })).toEqual({ ok: false, error: "invalid" });
    expect(await updateTask(db, { taskId, state_id: stateId })).toEqual({ ok: false, error: "invalid" });
    expect(from).not.toHaveBeenCalled();
  });

  it("zero linhas alteradas e recusa", async () => {
    const { db } = fakeDb([{ data: [] }]);
    expect(await updateTask(db, { taskId, title: "x" })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("moveTask", () => {
  it("grava a media dos vizinhos lidos do banco", async () => {
    const { db, calls } = fakeDb([
      { data: [row(taskId, otherState, 1), row(prevId, stateId, 100), row(nextId, stateId, 200)] },
      { data: [{ id: taskId }] },
    ]);
    expect(await moveTask(db, { taskId, stateId, prevId, nextId })).toEqual({ ok: true });
    expect(argsOf(calls, "update")?.[0]).toEqual({ state_id: stateId, sort_order: 150 });
  });

  it("sem vizinho abaixo vai para o fim real da coluna", async () => {
    const { db, calls } = fakeDb([
      { data: [row(taskId, otherState, 1), row(prevId, stateId, 100)] },
      { data: { sort_order: 900 } },
      { data: [{ id: taskId }] },
    ]);
    await moveTask(db, { taskId, stateId, prevId, nextId: null });
    expect(argsOf(calls, "update")?.[0]).toEqual({ state_id: stateId, sort_order: 900 + 65535 });
    expect(argsOf(calls, "neq")).toEqual(["id", taskId]);
  });

  it("no topo fica um passo antes do primeiro", async () => {
    const { db, calls } = fakeDb([
      { data: [row(taskId, otherState, 1), row(nextId, stateId, 100)] },
      { data: [{ id: taskId }] },
    ]);
    await moveTask(db, { taskId, stateId, nextId });
    expect(argsOf(calls, "update")?.[0]).toEqual({ state_id: stateId, sort_order: 100 - 65535 });
  });

  it("ignora vizinho que saiu da coluna enquanto a tela estava velha", async () => {
    const { db, calls } = fakeDb([
      { data: [row(taskId, stateId, 1), row(prevId, stateId, 100), row(nextId, otherState, 200)] },
      { data: { sort_order: 300 } },
      { data: [{ id: taskId }] },
    ]);
    await moveTask(db, { taskId, stateId, prevId, nextId });
    expect(argsOf(calls, "update")?.[0]).toEqual({ state_id: stateId, sort_order: 300 + 65535 });
  });

  it("task invisivel para a pessoa nao e movida", async () => {
    const { db, calls } = fakeDb([{ data: [] }]);
    expect(await moveTask(db, { taskId, stateId })).toEqual({ ok: false, error: "not_found" });
    expect(argsOf(calls, "update")).toBeUndefined();
  });

  it("viewer le a task, mas o update nao acha a linha", async () => {
    const { db } = fakeDb([{ data: [row(taskId, stateId, 1)] }, { data: null }, { data: [] }]);
    expect(await moveTask(db, { taskId, stateId })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("arquivar", () => {
  it("arquiva a task e as sub-tasks abertas", async () => {
    const { db, calls } = fakeDb([{ data: [{ id: taskId }] }]);
    expect(await archiveTask(db, { taskId })).toEqual({ ok: true });
    expect(argsOf(calls, "or")?.[0]).toBe(`id.eq.${taskId},parent_id.eq.${taskId}`);
    expect(argsOf(calls, "is")).toEqual(["archived_at", null]);
  });

  it("restaura so o que foi arquivado junto", async () => {
    const archivedAt = "2026-11-05T12:00:00.000Z";
    const { db, calls } = fakeDb([{ data: { archived_at: archivedAt } }, { data: [{ id: taskId }] }]);
    expect(await unarchiveTask(db, { taskId })).toEqual({ ok: true });
    expect(argsOf(calls, "update")?.[0]).toEqual({ archived_at: null });
    expect(argsOf(calls, "eq")).toEqual(["id", taskId]);
    expect(calls.filter((call) => call.method === "eq").at(-1)?.args).toEqual(["archived_at", archivedAt]);
  });
});

describe("responsaveis", () => {
  const userId = "a0000000-0000-4000-a000-000000000001";

  it("adicionar duas vezes nao falha", async () => {
    const { db, calls } = fakeDb([{ data: null }]);
    expect(await setTaskAssignee(db, { taskId, userId, assigned: true })).toEqual({ ok: true });
    expect(argsOf(calls, "upsert")?.[1]).toEqual({ onConflict: "task_id,user_id", ignoreDuplicates: true });
  });

  it("remove pela chave composta", async () => {
    const { db, calls } = fakeDb([{ data: null }]);
    await setTaskAssignee(db, { taskId, userId, assigned: false });
    expect(calls.filter((call) => call.method === "eq").map((call) => call.args)).toEqual([
      ["task_id", taskId],
      ["user_id", userId],
    ]);
  });

  it("traduz responsavel fora do projeto", async () => {
    const { db } = fakeDb([{ error: { code: "42501" } }]);
    expect(await setTaskAssignee(db, { taskId, userId, assigned: true })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("reassignTask", () => {
  const taskId = "e0000000-0000-4000-a000-000000000001";
  const ana = "a0000000-0000-4000-a000-000000000001";
  const bia = "a0000000-0000-4000-a000-000000000002";

  it("a pessoa de destino entra antes de a de origem sair", async () => {
    const { db, calls } = fakeDb([{ data: null }, { data: [{ task_id: taskId }] }]);
    expect(await reassignTask(db, { taskId, fromUserId: ana, toUserId: bia })).toEqual({ ok: true });
    const order = calls.filter((call) => call.method === "upsert" || call.method === "delete").map((call) => call.method);
    expect(order).toEqual(["upsert", "delete"]);
    expect(argsOf(calls, "upsert")?.[0]).toEqual({ task_id: taskId, user_id: bia });
  });

  it("falhando a entrada, ninguem sai", async () => {
    const { db, calls } = fakeDb([{ error: { code: "42501" } }]);
    expect(await reassignTask(db, { taskId, fromUserId: ana, toUserId: bia })).toEqual({ ok: false, error: "forbidden" });
    expect(calls.some((call) => call.method === "delete")).toBe(false);
  });

  it("para Sem responsavel, so sai; zero linhas e recusa", async () => {
    const { db } = fakeDb([{ data: [] }]);
    expect(await reassignTask(db, { taskId, fromUserId: ana, toUserId: null })).toEqual({ ok: false, error: "forbidden" });
  });

  it("de Sem responsavel, so entra", async () => {
    const { db, calls } = fakeDb([{ data: null }]);
    expect(await reassignTask(db, { taskId, fromUserId: null, toUserId: bia })).toEqual({ ok: true });
    expect(calls.some((call) => call.method === "delete")).toBe(false);
  });

  it("origem e destino iguais e invalido", async () => {
    const { db } = fakeDb([]);
    expect(await reassignTask(db, { taskId, fromUserId: ana, toUserId: ana })).toEqual({ ok: false, error: "invalid" });
  });
});

describe("swapTaskLabel", () => {
  const taskId = "e0000000-0000-4000-a000-000000000001";
  const l1 = "b0000000-0000-4000-a000-000000000001";
  const l2 = "b0000000-0000-4000-a000-000000000002";

  it("troca a label da raia e mantem as outras", async () => {
    const { db, calls } = fakeDb([{ data: null }, { data: [{ task_id: taskId }] }]);
    expect(await swapTaskLabel(db, { taskId, fromLabelId: l1, toLabelId: l2 })).toEqual({ ok: true });
    expect(argsOf(calls, "upsert")?.[0]).toEqual({ task_id: taskId, label_id: l2 });
  });
});

describe("createTask vinda de uma raia", () => {
  const projectId = "c0000000-0000-4000-a000-000000000001";
  const stateId = "d0000000-0000-4000-a000-000000000001";
  const assigneeId = "a0000000-0000-4000-a000-000000000001";

  it("nasce com a pessoa da raia", async () => {
    const { db, calls } = fakeDb([
      { data: null },
      { data: [{ id: "e0000000-0000-4000-a000-000000000001", sequence_id: 3 }] },
      { data: null },
    ]);
    const result = await createTask(db, { projectId, stateId, title: "x", assigneeId });
    expect(result.ok).toBe(true);
    const insert = calls.filter((call) => call.method === "insert").at(-1);
    expect(insert?.table).toBe("task_assignees");
    expect(insert?.args[0]).toEqual([{ task_id: "e0000000-0000-4000-a000-000000000001", user_id: assigneeId }]);
  });
});

describe("createTasks", () => {
  const person = "a0000000-0000-4000-a000-000000000001";
  const label = "f0000000-0000-4000-a000-000000000001";
  const created = [
    { id: nextId, sequence_id: 9 },
    { id: taskId, sequence_id: 8 },
  ];

  it("cria em um insert so, em sequencia na coluna, e liga pelo numero", async () => {
    const { db, calls, from } = fakeDb([
      { data: { id: stateId } },
      { data: { sort_order: 1000 } },
      { data: created },
      { data: null },
      { data: null },
    ]);
    const result = await createTasks(db, {
      projectId,
      tasks: [
        { title: "A", assigneeIds: [person, person], descriptionMd: "x" },
        { title: "B", labelIds: [label] },
      ],
    });
    expect(result).toEqual({
      ok: true,
      data: {
        tasks: [
          { id: taskId, sequenceId: 8 },
          { id: nextId, sequenceId: 9 },
        ],
        incomplete: null,
      },
    });
    expect(from).toHaveBeenCalledTimes(5);
    const inserts = calls.filter((call) => call.method === "insert").map((call) => call.args[0]);
    expect(inserts[0]).toMatchObject([
      { title: "A", description_md: "x", sort_order: 1000 + 65535 },
      { title: "B", sort_order: 1000 + 2 * 65535 },
    ]);
    expect(inserts[1]).toEqual([{ task_id: taskId, user_id: person }]);
    expect(inserts[2]).toEqual([{ task_id: nextId, label_id: label }]);
  });

  it("nao passa de 25 nem chama o banco com lote vazio", async () => {
    const { db, from } = fakeDb([]);
    const tasks = Array.from({ length: 26 }, () => ({ title: "x" }));
    expect(await createTasks(db, { projectId, tasks })).toEqual({ ok: false, error: "invalid" });
    expect(await createTasks(db, { projectId, tasks: [] })).toEqual({ ok: false, error: "invalid" });
    expect(from).not.toHaveBeenCalled();
  });

  it("sem responsavel gravado, avisa que as tasks ja existem", async () => {
    const { db } = fakeDb([
      { data: null },
      { data: [{ id: taskId, sequence_id: 1 }] },
      { error: { code: "42501" } },
    ]);
    const result = await createTasks(db, { projectId, tasks: [{ title: "A", stateId, assigneeIds: [person] }] });
    expect(result).toEqual({
      ok: true,
      data: { tasks: [{ id: taskId, sequenceId: 1 }], incomplete: { step: "assignees", error: "forbidden" } },
    });
  });
});

describe("changeTask", () => {
  const person = "a0000000-0000-4000-a000-000000000001";
  const current = { data: { state_id: stateId, archived_at: null } };

  it("nada para alterar nao chama o banco", async () => {
    const { db, from } = fakeDb([]);
    expect(await changeTask(db, { taskId })).toEqual({ ok: false, error: "invalid" });
    expect(from).not.toHaveBeenCalled();
  });

  it("task arquivada e conflito e nao muda nada", async () => {
    const { db, from } = fakeDb([{ data: { state_id: stateId, archived_at: "2026-11-05T00:00:00Z" } }]);
    expect(await changeTask(db, { taskId, title: "x" })).toEqual({ ok: false, error: "conflict" });
    expect(from).toHaveBeenCalledTimes(1);
  });

  it("pedir o estado atual nao reordena", async () => {
    const { db, from } = fakeDb([current]);
    expect(await changeTask(db, { taskId, stateId })).toEqual({ ok: true });
    expect(from).toHaveBeenCalledTimes(1);
  });

  it("muda de estado pelo moveTask", async () => {
    const { db, calls } = fakeDb([
      current,
      { data: [row(taskId, stateId, 1)] },
      { data: null },
      { data: [{ id: taskId }] },
    ]);
    expect(await changeTask(db, { taskId, stateId: otherState })).toEqual({ ok: true });
    expect(argsOf(calls, "update")?.[0]).toEqual({ state_id: otherState, sort_order: 65535 });
  });

  it("leitor: remover responsavel volta zero linhas e e recusa", async () => {
    const { db } = fakeDb([current, { data: [] }]);
    expect(await changeTask(db, { taskId, removeAssigneeIds: [person] })).toEqual({ ok: false, error: "forbidden" });
  });
});
