import { describe, expect, it } from "vitest";
import { addAttachment, MAX_ATTACHMENT_BYTES, removeAttachment, requestAttachmentUpload } from "./attachments";
import { argsOf, fakeDb } from "./fake-db";

const taskId = "e0000000-0000-4000-a000-000000000001";
const attachmentId = "f0000000-0000-4000-a000-000000000001";
const open = { data: { archived_at: null } };

describe("requestAttachmentUpload", () => {
  it("assina um caminho aleatorio na pasta da task", async () => {
    const { db, calls } = fakeDb([open], [{ data: { path: "p", token: "tk" } }]);
    const result = await requestAttachmentUpload(db, { taskId, fileName: "a.pdf", sizeBytes: 10 });
    expect(result).toEqual({ ok: true, data: { path: "p", token: "tk" } });
    const [path] = argsOf(calls, "createSignedUploadUrl") as [string];
    expect(path).toMatch(new RegExp(`^${taskId}/[0-9a-f-]{36}$`));
  });

  it("recusa arquivo grande, vazio e task arquivada", async () => {
    const big = await requestAttachmentUpload(fakeDb([]).db, { taskId, fileName: "a", sizeBytes: MAX_ATTACHMENT_BYTES + 1 });
    expect(big).toEqual({ ok: false, error: "invalid" });
    expect(await requestAttachmentUpload(fakeDb([]).db, { taskId, fileName: "a", sizeBytes: 0 })).toEqual({ ok: false, error: "invalid" });
    const archived = fakeDb([{ data: { archived_at: "2026-01-01" } }]);
    expect(await requestAttachmentUpload(archived.db, { taskId, fileName: "a", sizeBytes: 1 })).toEqual({ ok: false, error: "conflict" });
  });

  it("recusa da policy do bucket vira forbidden", async () => {
    const { db } = fakeDb([open], [{ error: { code: "x", message: "new row violates row-level security policy" } as never }]);
    expect(await requestAttachmentUpload(db, { taskId, fileName: "a", sizeBytes: 1 })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("addAttachment", () => {
  it("manda so caminho e nome: tamanho, tipo e autor vem do banco", async () => {
    const { db, calls } = fakeDb([open, { data: null }]);
    const result = await addAttachment(db, { taskId, path: `${taskId}/x`, fileName: " nota.txt " });
    expect(result.ok).toBe(true);
    const row = argsOf(calls, "insert")?.[0] as Record<string, unknown>;
    expect(row).toMatchObject({ task_id: taskId, storage_path: `${taskId}/x`, file_name: "nota.txt" });
    expect(Object.keys(row).sort()).toEqual(["file_name", "id", "storage_path", "task_id"]);
  });

  it("arquivo que nao foi enviado vira invalid", async () => {
    const { db } = fakeDb([open, { error: { code: "23514" } }]);
    expect(await addAttachment(db, { taskId, path: `${taskId}/x`, fileName: "a" })).toEqual({ ok: false, error: "invalid" });
  });
});

describe("removeAttachment", () => {
  const row = { data: { task_id: taskId, storage_path: `${taskId}/x` } };

  it("apaga o arquivo e depois a linha", async () => {
    const { db, calls } = fakeDb([row, open, { data: [{ id: attachmentId }] }], [{ data: [{ name: "x" }] }]);
    expect(await removeAttachment(db, { attachmentId })).toEqual({ ok: true });
    const order = calls.map((call) => call.method).filter((method) => method === "remove" || method === "delete");
    expect(order).toEqual(["remove", "delete"]);
  });

  it("sem permissao no Storage, a linha fica", async () => {
    const { db, calls } = fakeDb([row, open], [{ data: [] }]);
    expect(await removeAttachment(db, { attachmentId })).toEqual({ ok: false, error: "forbidden" });
    expect(calls.some((call) => call.method === "delete")).toBe(false);
  });
});
