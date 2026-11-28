"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import {
  archivePageAction,
  createPageAction,
  movePageAction,
  restorePageVersionAction,
  savePageAction,
  unarchivePageAction,
} from "@/app/(app)/p/[identifier]/docs/actions";
import { getPage, listArchivedPages, listPages, listPageVersions } from "@/lib/docs/queries";
import { createClient } from "@/lib/supabase/browser";
import type { ServiceError } from "@/server/services/result";

export type DocsProject = { id: string; workspaceId: string; identifier: string; name: string };

const REALTIME_DEBOUNCE_MS = 300;

export const docsKeys = {
  all: (projectId: string) => ["docs", projectId] as const,
  list: (projectId: string) => ["docs", projectId, "list"] as const,
  archived: (projectId: string) => ["docs", projectId, "archived"] as const,
  page: (projectId: string, pageId: string) => ["docs", projectId, "page", pageId] as const,
  versions: (projectId: string, pageId: string) => ["docs", projectId, "versions", pageId] as const,
};

export function usePages(projectId: string) {
  const db = createClient();
  return useQuery({ queryKey: docsKeys.list(projectId), queryFn: () => listPages(db, projectId) });
}

export function useArchivedPages(projectId: string, enabled: boolean) {
  const db = createClient();
  return useQuery({ queryKey: docsKeys.archived(projectId), queryFn: () => listArchivedPages(db, projectId), enabled });
}

export function usePage(projectId: string, pageId: string | null) {
  const db = createClient();
  return useQuery({
    queryKey: docsKeys.page(projectId, pageId ?? ""),
    queryFn: () => getPage(db, pageId!),
    enabled: pageId !== null,
  });
}

export function usePageVersions(projectId: string, pageId: string, enabled: boolean) {
  const db = createClient();
  return useQuery({
    queryKey: docsKeys.versions(projectId, pageId),
    queryFn: () => listPageVersions(db, pageId),
    enabled,
  });
}

/**
 * Paginas do projeto pelo Realtime. Cada evento so invalida o cache: a arvore e a
 * pagina aberta leem de novo. Quem decide o que fazer com o texto e o editor.
 */
export function useDocsRealtime(projectId: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const db = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let connectedBefore = false;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: docsKeys.all(projectId) }), REALTIME_DEBOUNCE_MS);
    };
    const channel = db
      .channel(`pages:${projectId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "pages", filter: `project_id=eq.${projectId}` }, refresh)
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (connectedBefore) refresh();
        connectedBefore = true;
      });
    return () => {
      clearTimeout(timer);
      void db.removeChannel(channel);
    };
  }, [projectId, queryClient]);
}

type Plain = { ok: true } | { ok: false; error: ServiceError };

/** Escritas da arvore. O retorno vai para quem chamou mostrar o erro. */
export function useDocsActions(projectId: string, onError: (error: ServiceError) => void) {
  const queryClient = useQueryClient();
  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: docsKeys.all(projectId) }),
    [projectId, queryClient],
  );
  const run = useCallback(
    async (call: Promise<Plain>) => {
      const result = await call.catch(() => ({ ok: false, error: "failed" }) as const);
      if (!result.ok) onError(result.error);
      await refresh();
      return result.ok;
    },
    [onError, refresh],
  );

  return {
    refresh,
    create: async (parentId: string | null) => {
      const result = await createPageAction({ projectId, parentId }).catch(() => ({ ok: false, error: "failed" }) as const);
      await refresh();
      if (!result.ok) {
        onError(result.error);
        return null;
      }
      return result.data.id;
    },
    rename: async (pageId: string, title: string, expectedVersion: number) => {
      const result = await savePageAction({ pageId, expectedVersion, title }).catch(
        () => ({ ok: false, error: "failed" }) as const,
      );
      if (!result.ok) onError(result.error);
      await refresh();
    },
    move: (pageId: string, parentId: string | null, index: number) => run(movePageAction({ pageId, parentId, index })),
    archive: (pageId: string) => run(archivePageAction({ pageId })),
    unarchive: (pageId: string) => run(unarchivePageAction({ pageId })),
    save: savePageAction,
    restore: restorePageVersionAction,
  };
}
