"use client";

import { Share2, Trash2, UserRound } from "lucide-react";
import { useState } from "react";
import {
  createSavedViewAction,
  deleteSavedViewAction,
  updateSavedViewAction,
} from "@/app/(app)/p/[identifier]/tasks/actions";
import { t } from "@/lib/strings-pt";
import {
  defaultDisplay,
  emptyFilters,
  serializeTaskQuery,
  taskDisplaySchema,
  taskFiltersSchema,
  type TaskQuery,
} from "@/lib/tasks/filters";
import type { SavedViewRow } from "@/lib/tasks/queries";
import { cn } from "@/lib/utils";
import { FilterMenu, MenuHeading } from "./filter-menu";
import { useSavedViews } from "./use-project-data";

const strings = t.views;

/** O JSON da visao pode ter sido gravado por outra versao do app: o que nao vale cai no padrao. */
function queryOf(view: SavedViewRow): TaskQuery {
  const filters = taskFiltersSchema.safeParse(view.filters);
  const display = taskDisplaySchema.safeParse(view.display);
  return {
    filters: filters.success ? filters.data : emptyFilters,
    display: display.success ? display.data : defaultDisplay,
  };
}

export function SavedViews({
  projectId,
  currentUserId,
  query,
  onApply,
  notify,
}: {
  projectId: string;
  currentUserId: string;
  query: TaskQuery;
  onApply: (query: TaskQuery) => void;
  notify: (notice: { text: string }) => void;
}) {
  const { views, refresh } = useSavedViews(projectId);
  const [busy, setBusy] = useState(false);
  const rows = views.data ?? [];
  const mine = rows.filter((view) => view.owner_id === currentUserId);
  const shared = rows.filter((view) => view.owner_id !== currentUserId);
  const current = serializeTaskQuery(query);
  const activeView = rows.find((view) => serializeTaskQuery(queryOf(view)) === current && current !== "");

  /** As views nao passam pelo Realtime: quem salva recarrega a lista. */
  async function run(action: () => Promise<{ ok: boolean; error?: string }>, success?: string) {
    setBusy(true);
    const result = await action().catch(() => ({ ok: false, error: "failed" }));
    setBusy(false);
    if (!result.ok) {
      const code = (result.error ?? "failed") as keyof typeof t.common.errors;
      notify({ text: t.common.errors[code] ?? t.common.errors.failed });
      return false;
    }
    if (success) notify({ text: success });
    await refresh();
    return true;
  }

  const row = (view: SavedViewRow, owned: boolean) => {
    const active = view.id === activeView?.id;
    return (
      <li key={view.id} className="flex items-center gap-0.5">
        <button
          type="button"
          aria-pressed={active}
          onClick={() => onApply(queryOf(view))}
          className={cn("min-h-8 min-w-0 flex-1 rounded px-2 py-1 text-left hover:bg-muted", active && "bg-accent font-medium")}
        >
          <span className="block truncate">{view.name}</span>
          {!owned && (
            <span className="block truncate text-xs text-muted-foreground">
              {strings.sharedBy(view.profiles?.full_name || view.profiles?.email || "")}
            </span>
          )}
        </button>
        {owned && (
          <>
            <button
              type="button"
              disabled={busy}
              title={view.is_shared ? strings.makePrivate : strings.makeShared}
              aria-label={`${view.is_shared ? strings.makePrivate : strings.makeShared}: ${view.name}`}
              onClick={() => void run(() => updateSavedViewAction({ id: view.id, isShared: !view.is_shared }))}
              className="flex size-7 shrink-0 items-center justify-center rounded hover:bg-muted"
            >
              {view.is_shared ? <Share2 className="size-3.5" aria-hidden /> : <UserRound className="size-3.5" aria-hidden />}
            </button>
            <button
              type="button"
              disabled={busy}
              title={strings.remove(view.name)}
              aria-label={strings.remove(view.name)}
              onClick={() => void run(() => deleteSavedViewAction({ id: view.id }))}
              className="flex size-7 shrink-0 items-center justify-center rounded hover:bg-muted"
            >
              <Trash2 className="size-3.5" aria-hidden />
            </button>
          </>
        )}
      </li>
    );
  };

  return (
    <FilterMenu label={activeView ? activeView.name : strings.title}>
      {rows.length === 0 && <p className="px-2 py-2 text-xs text-muted-foreground">{strings.none}</p>}
      {mine.length > 0 && (
        <>
          <MenuHeading>{strings.mine}</MenuHeading>
          <ul>{mine.map((view) => row(view, true))}</ul>
        </>
      )}
      {shared.length > 0 && (
        <>
          <MenuHeading>{strings.shared}</MenuHeading>
          <ul>{shared.map((view) => row(view, false))}</ul>
        </>
      )}
      <form
        className="mt-1 space-y-1.5 border-t p-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          const name = String(data.get("name") ?? "").trim();
          if (!name) return;
          void run(
            () =>
              createSavedViewAction({
                projectId,
                name,
                filters: query.filters,
                display: query.display,
                isShared: data.get("shared") === "on",
              }),
            strings.saved,
          ).then((saved) => {
            if (saved) form.reset();
          });
        }}
      >
        <input
          name="name"
          required
          maxLength={100}
          placeholder={strings.name}
          aria-label={strings.name}
          autoComplete="off"
          className="w-full rounded border border-input bg-background px-2 py-1 text-xs"
        />
        <label className="flex items-center gap-1.5 text-xs">
          <input name="shared" type="checkbox" />
          {strings.share}
        </label>
        <button disabled={busy} className="w-full rounded bg-primary py-1 text-xs font-medium text-primary-foreground disabled:opacity-60">
          {strings.save}
        </button>
      </form>
    </FilterMenu>
  );
}
