import { z } from "zod";
import { sortOrderAt } from "@/lib/docs/tree";
import type { Db } from "./db";
import { dbFailure, fail, type ServiceError, type ServiceResult } from "./result";

/**
 * Paginas do projeto. Versao, autoria, canal e historico sao do banco (trigger
 * `page_versioning`). Salvar usa controle otimista: `where version = :lida`. Quem
 * salvou com uma versao velha recebe o estado atual, para decidir sem perder texto.
 */

export const PAGE_TITLE_MAX = 200;
export const PAGE_CONTENT_MAX = 200_000;
export const UNTITLED = "Sem título";

const title = z
  .string()
  .max(PAGE_TITLE_MAX)
  .transform((value) => value.trim() || UNTITLED);
const content = z.string().max(PAGE_CONTENT_MAX);

const createInput = z.object({
  projectId: z.uuid(),
  parentId: z.uuid().nullish(),
  title: title.optional(),
  contentMd: content.optional(),
});
const saveInput = z
  .object({
    pageId: z.uuid(),
    expectedVersion: z.number().int().positive(),
    title: title.optional(),
    contentMd: content.optional(),
    mode: z.enum(["replace", "append"]).default("replace"),
  })
  .refine((value) => value.title !== undefined || value.contentMd !== undefined);
const moveInput = z.object({ pageId: z.uuid(), parentId: z.uuid().nullable(), index: z.number().int().min(0) });
const pageIdInput = z.object({ pageId: z.uuid() });
const restoreInput = z.object({ pageId: z.uuid(), versionId: z.number().int().positive(), expectedVersion: z.number().int().positive() });

/** O que a outra pessoa salvou, para o aviso de conflito. */
export type PageState = {
  version: number;
  title: string;
  contentMd: string;
  updatedAt: string;
  updatedBy: string | null;
  updatedSource: string | null;
  archived: boolean;
};

/** Em `conflict`, `current` traz o que esta salvo agora. */
export type SaveResult = { ok: true; data: { version: number } } | { ok: false; error: ServiceError; current?: PageState };

const stateColumns =
  "id, project_id, version, title, content_md, updated_at, updated_source, archived_at, updater:profiles!pages_updated_by_fkey(full_name, email)" as const;

async function readState(db: Db, pageId: string) {
  const { data, error } = await db.from("pages").select(stateColumns).eq("id", pageId).maybeSingle();
  if (error) return { error, page: null };
  if (!data) return { error: null, page: null };
  const state: PageState = {
    version: data.version,
    title: data.title,
    contentMd: data.content_md,
    updatedAt: data.updated_at,
    // Sem nome no perfil, o e-mail: "alguém" no aviso não ajuda a decidir.
    updatedBy: data.updater?.full_name || data.updater?.email || null,
    updatedSource: data.updated_source,
    archived: data.archived_at !== null,
  };
  return { error: null, page: { projectId: data.project_id, state } };
}

async function siblingsOf(db: Db, projectId: string, parentId: string | null, exceptId?: string) {
  let query = db.from("pages").select("id, sort_order").eq("project_id", projectId).is("archived_at", null);
  query = parentId ? query.eq("parent_id", parentId) : query.is("parent_id", null);
  if (exceptId) query = query.neq("id", exceptId);
  return query;
}

/** Nova pagina no fim das irmas. O id sai daqui, como nos comentarios. */
export async function createPage(db: Db, input: unknown): Promise<ServiceResult<{ id: string; version: number }>> {
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { projectId, parentId = null } = parsed.data;

  const { data: siblings, error: readError } = await siblingsOf(db, projectId, parentId);
  if (readError) return dbFailure(readError, "ler paginas");

  const id = crypto.randomUUID();
  const { error } = await db.from("pages").insert({
    id,
    project_id: projectId,
    parent_id: parentId,
    title: parsed.data.title ?? UNTITLED,
    content_md: parsed.data.contentMd ?? "",
    sort_order: sortOrderAt(siblings, siblings.length),
  });
  if (error) return dbFailure(error, "criar pagina");
  return { ok: true, data: { id, version: 1 } };
}

const joinMarkdown = (current: string, extra: string) =>
  current.trim() === "" ? extra : `${current.replace(/\s+$/, "")}\n\n${extra.replace(/^\s+/, "")}`;

/**
 * Salva titulo e texto se a pagina ainda esta na versao lida. Em `append`, o texto
 * entra no fim do atual. Pagina arquivada nao e editada: volta como conflito, com
 * `archived` ligado.
 */
export async function savePage(db: Db, input: unknown): Promise<SaveResult> {
  const parsed = saveInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { pageId, expectedVersion, mode } = parsed.data;

  const read = await readState(db, pageId);
  if (read.error) return dbFailure(read.error, "ler pagina");
  if (!read.page) return fail("not_found");
  const { state } = read.page;
  if (state.archived || state.version !== expectedVersion) return { ok: false, error: "conflict", current: state };

  const changes: { title?: string; content_md?: string } = {};
  if (parsed.data.title !== undefined) changes.title = parsed.data.title;
  if (parsed.data.contentMd !== undefined) {
    changes.content_md = mode === "append" ? joinMarkdown(state.contentMd, parsed.data.contentMd) : parsed.data.contentMd;
    if (changes.content_md.length > PAGE_CONTENT_MAX) return fail("invalid");
  }
  if (
    (changes.title === undefined || changes.title === state.title) &&
    (changes.content_md === undefined || changes.content_md === state.contentMd)
  ) {
    return { ok: true, data: { version: state.version } };
  }

  const { data, error } = await db
    .from("pages")
    .update(changes)
    .eq("id", pageId)
    .eq("version", expectedVersion)
    .is("archived_at", null)
    .select("version");
  if (error) return dbFailure(error, "salvar pagina");
  if (data.length > 0) return { ok: true, data: { version: data[0].version } };

  // Zero linhas: ou alguem salvou no meio, ou a RLS recusou.
  const again = await readState(db, pageId);
  if (again.error) return dbFailure(again.error, "ler pagina");
  if (!again.page) return fail("not_found");
  if (again.page.state.version !== expectedVersion || again.page.state.archived) {
    return { ok: false, error: "conflict", current: again.page.state };
  }
  return fail("forbidden");
}

/** Volta o titulo e o texto de um snapshot. O estado atual entra no historico. */
export async function restorePageVersion(db: Db, input: unknown): Promise<SaveResult> {
  const parsed = restoreInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { pageId, versionId, expectedVersion } = parsed.data;

  const { data: snapshot, error } = await db
    .from("page_versions")
    .select("title, content_md")
    .eq("id", versionId)
    .eq("page_id", pageId)
    .maybeSingle();
  if (error) return dbFailure(error, "ler versao");
  if (!snapshot) return fail("not_found");
  return savePage(db, { pageId, expectedVersion, title: snapshot.title, contentMd: snapshot.content_md });
}

/** Muda a mae e a posicao entre as irmas. A versao nao muda. */
export async function movePage(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = moveInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { pageId, parentId, index } = parsed.data;
  if (parentId === pageId) return fail("invalid");

  const { data: page, error: readError } = await db
    .from("pages")
    .select("project_id, archived_at")
    .eq("id", pageId)
    .maybeSingle();
  if (readError) return dbFailure(readError, "ler pagina");
  if (!page) return fail("not_found");
  if (page.archived_at) return fail("conflict");

  const { data: siblings, error: siblingsError } = await siblingsOf(db, page.project_id, parentId, pageId);
  if (siblingsError) return dbFailure(siblingsError, "ler paginas");

  const { data, error } = await db
    .from("pages")
    .update({ parent_id: parentId, sort_order: sortOrderAt(siblings, index) })
    .eq("id", pageId)
    .select("id");
  if (error) return dbFailure(error, "mover pagina");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

/** Arquiva a pagina. O banco leva as sub-paginas junto. Nada e apagado. */
export async function archivePage(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = pageIdInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { data, error } = await db
    .from("pages")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", parsed.data.pageId)
    .is("archived_at", null)
    .select("id");
  if (error) return dbFailure(error, "arquivar pagina");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}

/** Restaura a pagina e o que foi arquivado junto. Se a mae segue arquivada, vai para a raiz. */
export async function unarchivePage(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = pageIdInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { data, error } = await db
    .from("pages")
    .update({ archived_at: null })
    .eq("id", parsed.data.pageId)
    .not("archived_at", "is", null)
    .select("id");
  if (error) return dbFailure(error, "restaurar pagina");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}
