"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Archive, History } from "lucide-react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { timeAgo } from "@/lib/dates";
import type { PageListItem, PageVersion } from "@/lib/docs/queries";
import { buildTree, flattenTree, pathOf } from "@/lib/docs/tree";
import { t } from "@/lib/strings-pt";
import type { ServiceError } from "@/server/services/result";
import { PageHistory } from "./page-history";
import { PageTree, type TreeActions } from "./page-tree";
import {
  docsKeys,
  useArchivedPages,
  useDocsActions,
  useDocsRealtime,
  usePage,
  usePageVersions,
  usePages,
  type DocsProject,
} from "./use-docs-data";

// O Tiptap so baixa quando uma pagina abre.
const PageEditor = dynamic(() => import("./page-editor").then((module) => module.PageEditor), {
  ssr: false,
  loading: () => <p className="text-sm text-muted-foreground">{t.common.loading}</p>,
});

const strings = t.docs;
const NOTICE_MS = 6000;
const PAGE_PATH = /\/docs\/([0-9a-f-]{36})\/?$/i;

function ArchivedPages({ projectId, canWrite, onRestore }: { projectId: string; canWrite: boolean; onRestore: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const archived = useArchivedPages(projectId, open);
  return (
    <details className="text-sm" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer px-2 py-1 text-xs text-muted-foreground">{strings.archived}</summary>
      {archived.data?.length === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">{strings.archivedEmpty}</p>}
      <ul className="flex flex-col">
        {archived.data?.map((page) => (
          <li key={page.id} className="flex items-center gap-2 px-2 py-1">
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{page.title}</span>
            {canWrite && (
              <Button size="xs" variant="ghost" onClick={() => onRestore(page.id)}>
                {strings.restore}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ProjectDocs({ project, pageId: initialPageId, canWrite }: { project: DocsProject; pageId: string | null; canWrite: boolean }) {
  const pathname = usePathname();
  const pageId = pathname.match(PAGE_PATH)?.[1]?.toLowerCase() ?? initialPageId;
  const queryClient = useQueryClient();

  const pages = usePages(project.id);
  const page = usePage(project.id, pageId);
  useDocsRealtime(project.id);

  const [notice, setNotice] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const versions = usePageVersions(project.id, pageId ?? "", historyOpen && pageId !== null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const onError = useCallback((error: ServiceError) => setNotice(strings.errors[error]), []);
  const actions = useDocsActions(project.id, onError);

  // Trocar de pagina so troca a URL: nada de novo vai ao servidor.
  const basePath = `/p/${project.identifier}/docs`;
  const hrefFor = useCallback((id: string) => `${basePath}/${id}`, [basePath]);
  const open = useCallback((id: string) => window.history.pushState(null, "", hrefFor(id)), [hrefFor]);

  // Sem pagina na URL, abre a primeira (a Visao geral, quando existe).
  const first = useMemo(() => (pages.data ? flattenTree(buildTree(pages.data))[0] : undefined), [pages.data]);
  useEffect(() => {
    if (!pageId && first) window.history.replaceState(null, "", hrefFor(first.id));
  }, [first, hrefFor, pageId]);

  const treeActions: TreeActions = {
    create: async (parentId) => {
      const id = await actions.create(parentId);
      if (id) open(id);
    },
    rename: (item: PageListItem) => {
      const title = window.prompt(strings.renamePrompt, item.title);
      if (title === null || title.trim() === item.title) return;
      void actions.rename(item.id, title, item.version);
    },
    move: (id, parentId, index) => void actions.move(id, parentId, index),
    archive: (item: PageListItem) => {
      if (window.confirm(strings.archiveConfirm(item.title))) void actions.archive(item.id);
    },
  };

  const detail = page.data;
  const breadcrumb = useMemo(
    () => (pages.data && detail ? pathOf(pages.data, detail.id).slice(0, -1) : []),
    [pages.data, detail],
  );

  async function restore(version: PageVersion) {
    if (!detail || !window.confirm(strings.restoreConfirm)) return;
    const result = await actions.restore({ pageId: detail.id, versionId: version.id, expectedVersion: detail.version }).catch(
      () => ({ ok: false, error: "failed" }) as const,
    );
    setNotice(result.ok ? strings.restored : strings.errors[result.error]);
    await actions.refresh();
  }

  const editorPage = useMemo(
    () =>
      detail
        ? {
            id: detail.id,
            version: detail.version,
            title: detail.title,
            contentMd: detail.content_md,
            updatedBy: detail.updater?.full_name || detail.updater?.email || null,
          }
        : null,
    [detail],
  );

  const tree = pages.isError ? (
    <p className="px-2 text-sm text-destructive">{strings.loadError}</p>
  ) : !pages.data ? (
    <p className="px-2 text-sm text-muted-foreground">{t.common.loading}</p>
  ) : (
    <PageTree pages={pages.data} activeId={pageId} hrefFor={hrefFor} onOpen={open} canWrite={canWrite} actions={treeActions} />
  );

  const sidebar = (
    <>
      {tree}
      <ArchivedPages projectId={project.id} canWrite={canWrite} onRestore={(id) => void actions.unarchive(id)} />
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <aside className="border-b p-3 lg:w-64 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0">
        <details className="lg:hidden" open={!pageId}>
          <summary className="cursor-pointer text-sm font-medium">{strings.tree}</summary>
          <div className="flex flex-col gap-3 pt-2">{sidebar}</div>
        </details>
        <div className="hidden flex-col gap-3 lg:flex">{sidebar}</div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto p-4">
        {!pageId && pages.data?.length === 0 && (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-muted-foreground">{canWrite ? strings.emptyHint : strings.empty}</p>
          </div>
        )}
        {pageId && page.isPending && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
        {pageId && !page.isPending && (!detail || detail.project_id !== project.id) && (
          <p className="text-sm text-muted-foreground">{strings.notFound}</p>
        )}
        {detail && editorPage && detail.project_id === project.id && (
          <div className="mx-auto flex max-w-5xl flex-col gap-3 xl:flex-row xl:gap-6">
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {breadcrumb.length > 0 && <span className="truncate">{breadcrumb.map((item) => item.title).join(" / ")} /</span>}
                <span>
                  {strings.editedBy(
                    editorPage.updatedBy ?? strings.someone,
                    timeAgo(detail.updated_at),
                    detail.updated_source === "mcp",
                  )}
                </span>
                <div className="ml-auto flex gap-1">
                  <Button size="xs" variant="ghost" aria-pressed={historyOpen} onClick={() => setHistoryOpen((value) => !value)}>
                    <History aria-hidden /> {strings.history}
                  </Button>
                  {canWrite && !detail.archived_at && (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => {
                        if (window.confirm(strings.archiveConfirm(detail.title))) void actions.archive(detail.id);
                      }}
                    >
                      <Archive aria-hidden /> {strings.archive}
                    </Button>
                  )}
                </div>
              </div>
              {detail.archived_at && (
                <div role="status" className="flex items-center gap-3 rounded-md border bg-muted px-3 py-2 text-sm">
                  {strings.archivedBanner}
                  {canWrite && (
                    <Button size="xs" variant="outline" onClick={() => void actions.unarchive(detail.id)}>
                      {strings.restore}
                    </Button>
                  )}
                </div>
              )}
              {!canWrite && <p className="text-xs text-muted-foreground">{strings.readOnly}</p>}
              <PageEditor
                key={detail.id}
                page={editorPage}
                editable={canWrite && !detail.archived_at}
                onSave={actions.save}
                onSaved={() => {
                  void queryClient.invalidateQueries({ queryKey: docsKeys.list(project.id) });
                  void queryClient.invalidateQueries({ queryKey: docsKeys.page(project.id, detail.id) });
                  if (historyOpen) void queryClient.invalidateQueries({ queryKey: docsKeys.versions(project.id, detail.id) });
                }}
              />
            </div>
            {historyOpen && (
              <div className="xl:w-72 xl:shrink-0">
                <PageHistory
                  versions={versions.data}
                  loading={versions.isPending}
                  canRestore={canWrite && !detail.archived_at}
                  onRestore={(version) => void restore(version)}
                  onClose={() => setHistoryOpen(false)}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {notice && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-30 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
