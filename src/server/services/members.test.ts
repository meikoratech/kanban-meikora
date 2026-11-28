import { describe, expect, it } from "vitest";
import { argsOf, fakeDb } from "./fake-db";
import { saveInvitation } from "./members";

const workspaceId = "b0000000-0000-4000-a000-000000000001";

describe("saveInvitation", () => {
  it("normaliza o e-mail e grava o convite novo", async () => {
    const { db, calls } = fakeDb([{ error: null }]);
    const result = await saveInvitation(db, "u1", { workspaceId, email: " Nova@Teste.COM", role: "member" });
    expect(result).toEqual({ ok: true, email: "nova@teste.com" });
    const [row] = argsOf(calls, "insert") as [Record<string, unknown>];
    expect(row).toMatchObject({
      workspace_id: workspaceId,
      email: "nova@teste.com",
      invited_by: "u1",
      accepted_at: null,
      project_ids: [],
    });
    expect(calls.some((call) => call.method === "update")).toBe(false);
  });

  it("renova o convite existente so com as colunas editaveis", async () => {
    const { db, calls } = fakeDb([{ error: { code: "23505" } }, { data: [{ id: "i1" }], error: null }]);
    const result = await saveInvitation(db, "u1", { workspaceId, email: "nova@teste.com", role: "admin" });
    expect(result).toEqual({ ok: true, email: "nova@teste.com" });
    const [changes] = argsOf(calls, "update") as [Record<string, unknown>];
    expect(Object.keys(changes).sort()).toEqual(["accepted_at", "expires_at", "invited_by", "project_ids", "role"]);
    expect(changes).toMatchObject({ role: "admin", invited_by: "u1", accepted_at: null });
    const filters = calls.filter((call) => call.method === "eq").map((call) => call.args);
    expect(filters).toEqual([
      ["workspace_id", workspaceId],
      ["email", "nova@teste.com"],
    ]);
    expect(argsOf(calls, "select")).toEqual(["id"]);
  });

  it("trata zero linhas na renovacao como recusa", async () => {
    const { db } = fakeDb([{ error: { code: "23505" } }, { data: [], error: null }]);
    expect(await saveInvitation(db, "u1", { workspaceId, email: "a@b.com", role: "member" })).toEqual({
      ok: false,
      error: "forbidden",
    });
  });

  it("nao chama o banco com entrada invalida", async () => {
    const { db, from } = fakeDb([]);
    expect(await saveInvitation(db, "u1", { workspaceId, email: "x", role: "member" })).toEqual({ ok: false, error: "invalid" });
    expect(await saveInvitation(db, "u1", { workspaceId, email: "a@b.com", role: "root" })).toEqual({ ok: false, error: "invalid" });
    expect(await saveInvitation(db, "u1", { workspaceId: "1", email: "a@b.com", role: "member" })).toEqual({ ok: false, error: "invalid" });
    expect(from).not.toHaveBeenCalled();
  });

  it("traduz a recusa da RLS no insert e na renovacao", async () => {
    const insertRefused = fakeDb([{ error: { code: "42501" } }]);
    expect(await saveInvitation(insertRefused.db, "u1", { workspaceId, email: "a@b.com", role: "owner" })).toEqual({
      ok: false,
      error: "forbidden",
    });
    expect(insertRefused.from).toHaveBeenCalledTimes(1);

    const updateRefused = fakeDb([{ error: { code: "23505" } }, { error: { code: "42501" } }]);
    expect(await saveInvitation(updateRefused.db, "u1", { workspaceId, email: "a@b.com", role: "owner" })).toEqual({
      ok: false,
      error: "forbidden",
    });
  });

  it("devolve falha generica para outros erros", async () => {
    const { db } = fakeDb([{ error: { code: "XX000" } }]);
    expect(await saveInvitation(db, "u1", { workspaceId, email: "a@b.com", role: "member" })).toEqual({
      ok: false,
      error: "failed",
    });
  });
});
