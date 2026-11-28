import { describe, expect, it } from "vitest";
import { argsOf, fakeDb } from "./fake-db";
import { createProject, deleteState, moveState, setProjectLogo, updateProject, updateState } from "./projects";

const workspaceId = "b0000000-0000-4000-a000-000000000001";
const projectId = "c0000000-0000-4000-a000-000000000001";
const stateId = "d0000000-0000-4000-a000-000000000001";
const targetId = "d0000000-0000-4000-a000-000000000002";

describe("createProject", () => {
  it("normaliza o identificador", async () => {
    const { db, calls } = fakeDb([{ data: null }, { data: { id: projectId } }]);
    const result = await createProject(db, { workspaceId, name: " Site ", identifier: " web2 " });
    expect(result).toEqual({ ok: true, data: { id: projectId, identifier: "WEB2" } });
    expect(argsOf(calls, "insert")?.[0]).toMatchObject({ name: "Site", identifier: "WEB2", description: null });
    // A policy de leitura ainda nao enxerga a linha criada: RETURNING seria recusado.
    const insertAt = calls.findIndex((call) => call.method === "insert");
    expect(calls[insertAt + 1]).toMatchObject({ method: "select", args: ["id"] });
    expect(calls.filter((call) => call.method === "select")).toHaveLength(1);
    expect(calls.findIndex((call) => call.method === "eq")).toBeGreaterThan(insertAt);
  });

  it("recusa identificador fora do formato do banco", async () => {
    const { db, from } = fakeDb([]);
    for (const identifier of ["W", "1WEB", "WEB-2", "ABCDEFGHIJK"]) {
      expect(await createProject(db, { workspaceId, name: "x", identifier })).toEqual({ ok: false, error: "invalid" });
    }
    expect(from).not.toHaveBeenCalled();
  });

  it("identificador repetido vira conflito", async () => {
    const { db } = fakeDb([{ error: { code: "23505" } }]);
    expect(await createProject(db, { workspaceId, name: "x", identifier: "WEB" })).toEqual({ ok: false, error: "conflict" });
  });

  it("quem nao e admin do workspace e recusado pela RLS", async () => {
    const { db } = fakeDb([{ error: { code: "42501" } }]);
    expect(await createProject(db, { workspaceId, name: "x", identifier: "WEB" })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("createProject depois de criar", () => {
  it("falha ao ler o id nao vira erro: o projeto ja existe", async () => {
    const { db } = fakeDb([{ data: null }, { error: { code: "PGRST000" } }]);
    expect(await createProject(db, { workspaceId, name: "x", identifier: "WEB" })).toEqual({
      ok: true,
      data: { id: null, identifier: "WEB" },
    });
  });
});

describe("updateProject", () => {
  it("zero linhas alteradas e recusa", async () => {
    const { db } = fakeDb([{ data: [] }]);
    expect(await updateProject(db, { projectId, name: "x", identifier: "WEB" })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("updateState", () => {
  it("nao desmarca o padrao", async () => {
    const { db, calls } = fakeDb([{ data: [{ id: stateId }] }]);
    await updateState(db, { stateId, name: "Feito", group: "completed", isDefault: false });
    expect(argsOf(calls, "update")?.[0]).toEqual({ name: "Feito", group: "completed", color: null });
  });
});

describe("moveState", () => {
  it("sem vizinho nao faz nada", async () => {
    const { db, calls } = fakeDb([{ data: { project_id: projectId, sort_order: 1 } }, { data: null }]);
    expect(await moveState(db, { stateId, direction: "up" })).toEqual({ ok: true });
    expect(argsOf(calls, "update")).toBeUndefined();
  });
});

describe("deleteState", () => {
  const states = (isDefault = false) => [
    { id: stateId, project_id: projectId, name: "Velho", is_default: isDefault },
    { id: targetId, project_id: projectId, name: "Novo", is_default: false },
  ];

  it("move as tasks antes de apagar", async () => {
    const { db, from, calls } = fakeDb([
      { data: states() },
      { data: [{ id: stateId }] },
      { data: null },
      { data: [{ id: stateId }] },
    ]);
    expect(await deleteState(db, { stateId, moveToStateId: targetId })).toEqual({ ok: true });
    expect(from.mock.calls.map(([table]) => table)).toEqual(["states", "states", "tasks", "states"]);
    expect(calls.find((call) => call.table === "tasks" && call.method === "update")?.args[0]).toEqual({ state_id: targetId });
  });

  it("membro comum nao chega a mover as tasks", async () => {
    const { db, from } = fakeDb([{ data: states() }, { data: [] }]);
    expect(await deleteState(db, { stateId, moveToStateId: targetId })).toEqual({ ok: false, error: "forbidden" });
    expect(from.mock.calls.map(([table]) => table)).not.toContain("tasks");
  });

  it("nao apaga o estado padrao nem usa o proprio como destino", async () => {
    const { db } = fakeDb([{ data: states(true) }]);
    expect(await deleteState(db, { stateId, moveToStateId: targetId })).toEqual({ ok: false, error: "invalid" });
    const other = fakeDb([]);
    expect(await deleteState(other.db, { stateId, moveToStateId: stateId })).toEqual({ ok: false, error: "invalid" });
    expect(other.from).not.toHaveBeenCalled();
  });
});

describe("setProjectLogo", () => {
  const path = `${projectId}/0b9f3c1e-1111-4000-a000-000000000001.png`;

  it("troca a logo e devolve a anterior, para apagar o arquivo antigo", async () => {
    const { db, calls } = fakeDb([{ data: { logo_path: `${projectId}/antiga.png` } }, { data: [{ id: projectId }] }]);
    expect(await setProjectLogo(db, { projectId, logoPath: path })).toEqual({
      ok: true,
      data: { previous: `${projectId}/antiga.png` },
    });
    expect(argsOf(calls, "update")?.[0]).toEqual({ logo_path: path });
  });

  it("tira a logo com null", async () => {
    const { db, calls } = fakeDb([{ data: { logo_path: path } }, { data: [{ id: projectId }] }]);
    expect(await setProjectLogo(db, { projectId, logoPath: null })).toEqual({ ok: true, data: { previous: path } });
    expect(argsOf(calls, "update")?.[0]).toEqual({ logo_path: null });
  });

  it("recusa arquivo fora da pasta do projeto ou com extensao estranha", async () => {
    const { db, from } = fakeDb([]);
    for (const logoPath of [
      "c0000000-0000-4000-a000-000000000009/x.png",
      `${projectId}/x.svg`,
      `${projectId}/../x.png`,
      "x.png",
    ]) {
      expect(await setProjectLogo(db, { projectId, logoPath })).toEqual({ ok: false, error: "invalid" });
    }
    expect(from).not.toHaveBeenCalled();
  });

  it("zero linhas atualizadas e recusa (nao e admin do projeto)", async () => {
    const { db } = fakeDb([{ data: { logo_path: null } }, { data: [] }]);
    expect(await setProjectLogo(db, { projectId, logoPath: path })).toEqual({ ok: false, error: "forbidden" });
  });

  it("arquivo nao enviado vira invalido (trigger do banco)", async () => {
    const { db } = fakeDb([{ data: { logo_path: null } }, { error: { code: "23514" } }]);
    expect(await setProjectLogo(db, { projectId, logoPath: path })).toEqual({ ok: false, error: "invalid" });
  });
});
