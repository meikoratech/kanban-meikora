import { describe, expect, it } from "vitest";
import { addComment, deleteComment, updateComment } from "./comments";
import { argsOf, fakeDb } from "./fake-db";

const taskId = "e0000000-0000-4000-a000-000000000001";
const commentId = "f0000000-0000-4000-a000-000000000001";
const open = { data: { archived_at: null } };

describe("addComment", () => {
  it("grava o texto com o id gerado aqui, sem autor nem canal", async () => {
    const { db, calls } = fakeDb([open, { data: null }]);
    const result = await addComment(db, { taskId, bodyMd: "  Oi  " });
    expect(result.ok).toBe(true);
    const row = argsOf(calls, "insert")?.[0] as Record<string, unknown>;
    expect(row).toMatchObject({ task_id: taskId, body_md: "Oi" });
    expect(row).not.toHaveProperty("author_id");
    expect(row).not.toHaveProperty("source");
    if (result.ok) expect(row.id).toBe(result.data.id);
  });

  it("recusa texto vazio e task arquivada", async () => {
    expect(await addComment(fakeDb([]).db, { taskId, bodyMd: " " })).toEqual({ ok: false, error: "invalid" });
    expect(await addComment(fakeDb([{ data: { archived_at: "2026-01-01" } }]).db, { taskId, bodyMd: "x" })).toEqual({
      ok: false,
      error: "conflict",
    });
    expect(await addComment(fakeDb([{ data: null }]).db, { taskId, bodyMd: "x" })).toEqual({ ok: false, error: "not_found" });
  });

  it("traduz a recusa da RLS", async () => {
    const { db } = fakeDb([open, { error: { code: "42501" } }]);
    expect(await addComment(db, { taskId, bodyMd: "x" })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("updateComment e deleteComment", () => {
  it("edita so o texto", async () => {
    const { db, calls } = fakeDb([{ data: { task_id: taskId } }, open, { data: [{ id: commentId }] }]);
    expect(await updateComment(db, { commentId, bodyMd: "Novo" })).toEqual({ ok: true });
    expect(argsOf(calls, "update")?.[0]).toEqual({ body_md: "Novo" });
  });

  it("comentario de outra pessoa volta zero linhas e vira recusa", async () => {
    const edit = fakeDb([{ data: { task_id: taskId } }, open, { data: [] }]);
    expect(await updateComment(edit.db, { commentId, bodyMd: "x" })).toEqual({ ok: false, error: "forbidden" });
    const remove = fakeDb([{ data: { task_id: taskId } }, open, { data: [] }]);
    expect(await deleteComment(remove.db, { commentId })).toEqual({ ok: false, error: "forbidden" });
  });

  it("nao mexe em comentario de task arquivada", async () => {
    const { db } = fakeDb([{ data: { task_id: taskId } }, { data: { archived_at: "2026-01-01" } }]);
    expect(await deleteComment(db, { commentId })).toEqual({ ok: false, error: "conflict" });
  });
});
