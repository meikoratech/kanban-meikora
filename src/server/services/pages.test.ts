import { describe, expect, it } from "vitest";
import { argsOf, fakeDb } from "./fake-db";
import { archivePage, createPage, movePage, restorePageVersion, savePage, unarchivePage } from "./pages";

const projectId = "c0000000-0000-4000-a000-000000000001";
const pageId = "10000000-0000-4000-a000-000000000001";
const parentId = "10000000-0000-4000-a000-000000000002";

const row = (overrides: Record<string, unknown> = {}) => ({
  data: {
    id: pageId,
    project_id: projectId,
    version: 3,
    title: "Guia",
    content_md: "Texto atual",
    updated_at: "2026-11-06T10:00:00Z",
    updated_source: "web",
    archived_at: null,
    updater: { full_name: "Ana" },
    ...overrides,
  },
});

describe("createPage", () => {
  it("entra no fim das irmas, sem autor nem versao", async () => {
    const { db, calls } = fakeDb([{ data: [{ id: "x", sort_order: 1 }, { id: "y", sort_order: 4 }] }, { data: null }]);
    const result = await createPage(db, { projectId, parentId, title: "  Nova  " });
    expect(result.ok).toBe(true);
    const inserted = argsOf(calls, "insert")?.[0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ project_id: projectId, parent_id: parentId, title: "Nova", content_md: "", sort_order: 5 });
    expect(inserted).not.toHaveProperty("version");
    expect(inserted).not.toHaveProperty("created_by");
    if (result.ok) expect(inserted.id).toBe(result.data.id);
  });

  it("titulo vazio vira Sem título", async () => {
    const { db, calls } = fakeDb([{ data: [] }, { data: null }]);
    await createPage(db, { projectId, title: "   " });
    expect((argsOf(calls, "insert")?.[0] as Record<string, unknown>).title).toBe("Sem título");
  });

  it("traduz a recusa da RLS", async () => {
    const { db } = fakeDb([{ data: [] }, { error: { code: "42501" } }]);
    expect(await createPage(db, { projectId })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("savePage", () => {
  it("salva com a versao lida e devolve a nova", async () => {
    const { db, calls } = fakeDb([row(), { data: [{ version: 4 }] }]);
    expect(await savePage(db, { pageId, expectedVersion: 3, contentMd: "Novo" })).toEqual({ ok: true, data: { version: 4 } });
    expect(argsOf(calls, "update")?.[0]).toEqual({ content_md: "Novo" });
    expect(calls.filter((call) => call.method === "eq").map((call) => call.args)).toContainEqual(["version", 3]);
  });

  it("versao velha volta conflito com o texto de quem salvou, sem gravar", async () => {
    const { db, calls } = fakeDb([row({ version: 5, content_md: "Da Ana" })]);
    const result = await savePage(db, { pageId, expectedVersion: 3, contentMd: "Meu" });
    expect(result).toMatchObject({ ok: false, error: "conflict", current: { version: 5, contentMd: "Da Ana", updatedBy: "Ana" } });
    expect(argsOf(calls, "update")).toBeUndefined();
  });

  it("alguem salvou entre a leitura e a escrita: conflito", async () => {
    const { db } = fakeDb([row(), { data: [] }, row({ version: 4, content_md: "No meio" })]);
    expect(await savePage(db, { pageId, expectedVersion: 3, contentMd: "Meu" })).toMatchObject({
      error: "conflict",
      current: { version: 4, contentMd: "No meio" },
    });
  });

  it("zero linhas com a mesma versao e recusa da RLS", async () => {
    const { db } = fakeDb([row(), { data: [] }, row()]);
    expect(await savePage(db, { pageId, expectedVersion: 3, contentMd: "x" })).toEqual({ ok: false, error: "forbidden" });
  });

  it("append junta ao fim do texto atual", async () => {
    const { db, calls } = fakeDb([row({ content_md: "Atual\n\n" }), { data: [{ version: 4 }] }]);
    await savePage(db, { pageId, expectedVersion: 3, contentMd: "\n## Novo", mode: "append" });
    expect(argsOf(calls, "update")?.[0]).toEqual({ content_md: "Atual\n\n## Novo" });
  });

  it("sem mudanca nao grava", async () => {
    const { db, calls } = fakeDb([row()]);
    expect(await savePage(db, { pageId, expectedVersion: 3, title: "Guia", contentMd: "Texto atual" })).toEqual({
      ok: true,
      data: { version: 3 },
    });
    expect(argsOf(calls, "update")).toBeUndefined();
  });

  it("pagina arquivada nao e editada", async () => {
    const { db } = fakeDb([row({ archived_at: "2026-11-06" })]);
    expect(await savePage(db, { pageId, expectedVersion: 3, contentMd: "x" })).toMatchObject({
      error: "conflict",
      current: { archived: true },
    });
  });

  it("recusa entrada sem nada para salvar e pagina que nao existe", async () => {
    expect(await savePage(fakeDb([]).db, { pageId, expectedVersion: 3 })).toEqual({ ok: false, error: "invalid" });
    expect(await savePage(fakeDb([{ data: null }]).db, { pageId, expectedVersion: 3, contentMd: "x" })).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("restorePageVersion", () => {
  it("salva o titulo e o texto do snapshot com a versao lida", async () => {
    const { db, calls } = fakeDb([{ data: { title: "Antigo", content_md: "Texto antigo" } }, row(), { data: [{ version: 4 }] }]);
    expect(await restorePageVersion(db, { pageId, versionId: 7, expectedVersion: 3 })).toEqual({ ok: true, data: { version: 4 } });
    expect(argsOf(calls, "update")?.[0]).toEqual({ title: "Antigo", content_md: "Texto antigo" });
  });

  it("snapshot de outra pagina nao existe", async () => {
    const { db } = fakeDb([{ data: null }]);
    expect(await restorePageVersion(db, { pageId, versionId: 7, expectedVersion: 3 })).toEqual({ ok: false, error: "not_found" });
  });
});

describe("movePage, archivePage e unarchivePage", () => {
  it("move entre as irmas sem contar a propria pagina", async () => {
    const { db, calls } = fakeDb([
      { data: { project_id: projectId, archived_at: null } },
      { data: [{ id: "a", sort_order: 1 }, { id: "b", sort_order: 2 }] },
      { data: [{ id: pageId }] },
    ]);
    expect(await movePage(db, { pageId, parentId, index: 1 })).toEqual({ ok: true });
    expect(argsOf(calls, "update")?.[0]).toEqual({ parent_id: parentId, sort_order: 1.5 });
    expect(argsOf(calls, "neq")).toEqual(["id", pageId]);
  });

  it("nao move para dentro de si nem pagina arquivada", async () => {
    expect(await movePage(fakeDb([]).db, { pageId, parentId: pageId, index: 0 })).toEqual({ ok: false, error: "invalid" });
    const archived = fakeDb([{ data: { project_id: projectId, archived_at: "2026-11-06" } }]);
    expect(await movePage(archived.db, { pageId, parentId: null, index: 0 })).toEqual({ ok: false, error: "conflict" });
  });

  it("ciclo recusado pelo banco vira invalid", async () => {
    const { db } = fakeDb([
      { data: { project_id: projectId, archived_at: null } },
      { data: [] },
      { error: { code: "23514" } },
    ]);
    expect(await movePage(db, { pageId, parentId, index: 0 })).toEqual({ ok: false, error: "invalid" });
  });

  it("arquivar e restaurar sem permissao voltam recusa", async () => {
    expect(await archivePage(fakeDb([{ data: [] }]).db, { pageId })).toEqual({ ok: false, error: "forbidden" });
    expect(await unarchivePage(fakeDb([{ data: [] }]).db, { pageId })).toEqual({ ok: false, error: "forbidden" });
    const ok = fakeDb([{ data: [{ id: pageId }] }]);
    expect(await archivePage(ok.db, { pageId })).toEqual({ ok: true });
    expect(argsOf(ok.calls, "is")).toEqual(["archived_at", null]);
  });
});

describe("quem salvou", () => {
  it("sem nome no perfil, o conflito mostra o e-mail", async () => {
    const { db } = fakeDb([row({ version: 5, updater: { full_name: "", email: "ana@x.test" } })]);
    expect(await savePage(db, { pageId, expectedVersion: 3, contentMd: "x" })).toMatchObject({ current: { updatedBy: "ana@x.test" } });
  });
});
