import { describe, expect, it } from "vitest";
import { emptyFilters, defaultDisplay } from "@/lib/tasks/filters";
import { argsOf, fakeDb } from "./fake-db";
import { createSavedView, deleteSavedView, updateSavedView } from "./views";

const ownerId = "a0000000-0000-4000-a000-000000000001";
const projectId = "c0000000-0000-4000-a000-000000000001";
const id = "d0000000-0000-4000-a000-000000000001";
const base = { ownerId, projectId, name: " Atrasadas ", filters: emptyFilters, display: defaultDisplay };

describe("createSavedView", () => {
  it("grava o formato da URL, pessoal por padrao", async () => {
    const { db, calls } = fakeDb([{ data: { id } }]);
    expect(await createSavedView(db, base)).toEqual({ ok: true, data: { id } });
    expect(argsOf(calls, "insert")?.[0]).toMatchObject({
      owner_id: ownerId,
      project_id: projectId,
      name: "Atrasadas",
      filters: emptyFilters,
      is_shared: false,
    });
  });

  it("recusa filtro fora do formato e nome vazio", async () => {
    const { db, from } = fakeDb([]);
    expect(await createSavedView(db, { ...base, filters: { priorities: ["altissima"] } })).toEqual({ ok: false, error: "invalid" });
    expect(await createSavedView(db, { ...base, name: "  " })).toEqual({ ok: false, error: "invalid" });
    expect(await createSavedView(db, { ...base, projectId: null })).toEqual({ ok: false, error: "invalid" });
    expect(from).not.toHaveBeenCalled();
  });

  it("recusa da RLS vira forbidden", async () => {
    const { db } = fakeDb([{ error: { code: "42501" } }]);
    expect(await createSavedView(db, base)).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("updateSavedView", () => {
  it("altera so o que veio", async () => {
    const { db, calls } = fakeDb([{ data: [{ id }] }]);
    expect(await updateSavedView(db, { id, isShared: true })).toEqual({ ok: true });
    expect(argsOf(calls, "update")?.[0]).toEqual({ is_shared: true });
  });
  it("sem nada para alterar, invalido", async () => {
    const { db } = fakeDb([]);
    expect(await updateSavedView(db, { id })).toEqual({ ok: false, error: "invalid" });
  });
  it("visao de outra pessoa: zero linhas e recusa", async () => {
    const { db } = fakeDb([{ data: [] }]);
    expect(await updateSavedView(db, { id, name: "x" })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("deleteSavedView", () => {
  it("zero linhas e recusa", async () => {
    const { db } = fakeDb([{ data: [] }]);
    expect(await deleteSavedView(db, { id })).toEqual({ ok: false, error: "forbidden" });
  });
  it("apaga a propria", async () => {
    const { db } = fakeDb([{ data: [{ id }] }]);
    expect(await deleteSavedView(db, { id })).toEqual({ ok: true });
  });
});
