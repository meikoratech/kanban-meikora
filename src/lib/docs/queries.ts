import type { Db } from "@/server/services/db";
import { escapeLike } from "@/lib/tasks/search";

/**
 * Leituras de paginas, usadas no navegador e no MCP. O navegador le direto do
 * Supabase com o token da pessoa: a RLS decide, e o Worker nao gasta CPU.
 */

const PAGE_LIMIT = 500;
const VERSION_LIMIT = 50;
const SEARCH_LIMIT = 8;

const treeColumns = "id, parent_id, title, sort_order, version, updated_at" as const;

/** A arvore sem o texto: so o que a barra lateral mostra. */
export async function listPages(db: Db, projectId: string) {
  const { data, error } = await db
    .from("pages")
    .select(treeColumns)
    .eq("project_id", projectId)
    .is("archived_at", null)
    .order("sort_order")
    .limit(PAGE_LIMIT);
  if (error) throw new Error(error.code);
  return data;
}

export type PageListItem = Awaited<ReturnType<typeof listPages>>[number];

export async function listArchivedPages(db: Db, projectId: string) {
  const { data, error } = await db
    .from("pages")
    .select("id, parent_id, title, archived_at")
    .eq("project_id", projectId)
    .not("archived_at", "is", null)
    .order("archived_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.code);
  return data;
}

const pageColumns =
  "id, project_id, parent_id, title, content_md, version, archived_at, created_at, updated_at, updated_source, updater:profiles!pages_updated_by_fkey(full_name, email)" as const;

export async function getPage(db: Db, pageId: string) {
  const { data, error } = await db.from("pages").select(pageColumns).eq("id", pageId).maybeSingle();
  if (error) throw new Error(error.code);
  return data;
}

export type PageDetail = NonNullable<Awaited<ReturnType<typeof getPage>>>;

/** Snapshots do mais novo ao mais antigo, com o texto para pre-visualizar. */
export async function listPageVersions(db: Db, pageId: string) {
  const { data, error } = await db
    .from("page_versions")
    .select("id, version, title, content_md, source, created_at, author:profiles!page_versions_saved_by_fkey(full_name, email)")
    .eq("page_id", pageId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(VERSION_LIMIT);
  if (error) throw new Error(error.code);
  return data;
}

export type PageVersion = Awaited<ReturnType<typeof listPageVersions>>[number];

const searchColumns = "id, title, projects!inner(identifier, name, archived_at, workspace_id)" as const;

/** Busca do Ctrl+K: titulo primeiro, depois o texto. So projetos e paginas nao arquivados. */
export async function searchPages(db: Db, workspaceId: string, q: string) {
  const pattern = `%${escapeLike(q)}%`;
  const base = () =>
    db
      .from("pages")
      .select(searchColumns)
      .is("archived_at", null)
      .is("projects.archived_at", null)
      .eq("projects.workspace_id", workspaceId)
      .limit(SEARCH_LIMIT);
  const [byTitle, byContent] = await Promise.all([base().ilike("title", pattern), base().ilike("content_md", pattern)]);
  if (byTitle.error) throw new Error(byTitle.error.code);
  if (byContent.error) throw new Error(byContent.error.code);

  const rows = new Map<string, (typeof byTitle.data)[number]>();
  for (const row of [...byTitle.data, ...byContent.data]) if (!rows.has(row.id)) rows.set(row.id, row);
  return [...rows.values()].slice(0, SEARCH_LIMIT);
}
