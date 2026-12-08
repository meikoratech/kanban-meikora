"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { todayIso } from "@/lib/dates";
import { t } from "@/lib/strings-pt";
import { ALL_LANE, cellKey } from "@/lib/tasks/columns";
import {
  compareBy,
  matchesFilters,
  parseTaskQuery,
  serializeTaskQuery,
  type FilterContext,
  type TaskQuery,
} from "@/lib/tasks/filters";
import { buildGroups } from "@/lib/tasks/grouping";
import { celebrate } from "@/lib/ui/celebrate";
import { BoardSkeleton, BoardToolbar } from "./board-toolbar";
import { FilterBar } from "./filter-bar";
import { ProjectContextProvider, type ProjectContextValue } from "./project-context";
import { TaskGroups } from "./task-groups";
import { TaskCalendar } from "./task-calendar";
import { TaskPanel } from "./task-panel";
import {
  useProjectData,
  useTaskActions,
  useTasksRealtime,
  useTextHits,
  type ProjectRef,
} from "./use-project-data";

const TRUNCATED_AT = 1000;
const NOTICE_MS = 6000;

type Notice = { text: string; undo?: () => void };

export function ProjectTasks({
  project,
  canWrite,
  currentUserId,
}: {
  project: ProjectRef;
  canWrite: boolean;
  currentUserId: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const query = useMemo(() => parseTaskQuery(new URLSearchParams(search)), [search]);
  const seq = Number(pathname.match(/\/tasks\/(\d+)\/?$/)?.[1]) || null;

  const { tasks, states, labels, people } = useProjectData(project);
  const textHits = useTextHits(project.id, query.filters.q);
  useTasksRealtime(project.id);

  const [notice, setNotice] = useState<Notice | null>(null);
  const [composerKey, setComposerKey] = useState<string | null>(null);
  const [today] = useState(() => todayIso());

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const onError = useCallback((code: keyof typeof t.tasks.errors) => setNotice({ text: t.tasks.errors[code] }), []);
  const baseActions = useTaskActions(project, onError);

  // Concluir uma task (arrastando, pelo menu ou pelo painel) solta o confete.
  const taskList = tasks.data;
  const stateList = states.data;
  const actions = useMemo(
    () => ({
      ...baseActions,
      move: (taskId: string, stateId: string, prevId: string | null, nextId: string | null) => {
        const groupOf = (id: string | undefined) => stateList?.find((state) => state.id === id)?.group;
        const before = groupOf(taskList?.find((task) => task.id === taskId)?.state_id);
        if (groupOf(stateId) === "completed" && before !== "completed") celebrate();
        baseActions.move(taskId, stateId, prevId, nextId);
      },
    }),
    [baseActions, stateList, taskList],
  );

  // Abrir e fechar o painel so troca a URL: nada de novo vai ao servidor.
  const basePath = `/p/${project.identifier}/tasks`;
  const suffix = search ? `?${search}` : "";
  const taskHref = useCallback((n: number) => `${basePath}/${n}${suffix}`, [basePath, suffix]);
  const openTask = useCallback((n: number) => window.history.pushState(null, "", taskHref(n)), [taskHref]);
  const closeTask = useCallback(() => window.history.pushState(null, "", `${basePath}${suffix}`), [basePath, suffix]);

  // Filtrar tambem so troca a URL. Le a URL atual: a busca grava depois da pausa de
  // digitacao, e nao pode desfazer um filtro marcado nesse intervalo.
  const changeQuery = useCallback(
    (change: (current: TaskQuery) => TaskQuery) => {
      const current = parseTaskQuery(new URLSearchParams(window.location.search));
      const next = serializeTaskQuery(change(current));
      window.history.replaceState(null, "", `${window.location.pathname}${next ? `?${next}` : ""}`);
    },
    [],
  );

  const filterContext = useMemo<FilterContext | null>(() => {
    if (!states.data) return null;
    const groups = new Map(states.data.map((state) => [state.id, state.group]));
    return { today, identifier: project.identifier, groupOfState: (id) => groups.get(id), textHits };
  }, [project.identifier, states.data, textHits, today]);

  const visibleTasks = useMemo(() => {
    if (!tasks.data || !filterContext) return [];
    return tasks.data
      .filter((task) => matchesFilters(task, query.filters, filterContext))
      .sort(compareBy(query.display.orderBy));
  }, [filterContext, query.display.orderBy, query.filters, tasks.data]);

  const model = useMemo(() => {
    if (!states.data || !labels.data || !people.data) return null;
    return buildGroups(visibleTasks, {
      query,
      states: states.data,
      labels: labels.data,
      people: people.data,
      currentUserId,
      today,
    });
  }, [currentUserId, labels.data, people.data, query, states.data, today, visibleTasks]);

  const defaultStateId = (states.data?.find((state) => state.is_default) ?? states.data?.[0])?.id ?? null;
  const shortcutCell = useMemo(() => {
    if (!model) return null;
    const lane = model.lanes[0]?.key ?? ALL_LANE;
    const column = model.columns.find((candidate) => candidate.stateId === defaultStateId) ?? model.columns[0];
    return column ? cellKey(lane, column.key) : null;
  }, [defaultStateId, model]);

  const shortcut = useRef({ canWrite, shortcutCell, seq });
  useEffect(() => {
    shortcut.current = { canWrite, shortcutCell, seq };
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "c" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      const { canWrite: writable, shortcutCell: cell, seq: openSeq } = shortcut.current;
      if (!writable || !cell || openSeq) return;
      event.preventDefault();
      setComposerKey(cell);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // A busca global chega com ?new=1 para abrir o formulario de criacao.
  const wantsNew = searchParams.get("new") === "1";
  const [openedNew, setOpenedNew] = useState(false);
  if (wantsNew && shortcutCell && !openedNew) {
    setOpenedNew(true);
    if (canWrite) setComposerKey(shortcutCell);
  }
  useEffect(() => {
    if (wantsNew && openedNew) window.history.replaceState(null, "", window.location.pathname);
  }, [openedNew, wantsNew]);

  const value = useMemo<ProjectContextValue | null>(() => {
    if (!tasks.data || !states.data || !labels.data || !people.data || !filterContext) return null;
    return {
      project,
      canWrite,
      currentUserId,
      isVisible: (task) => matchesFilters(task, query.filters, filterContext),
      tasks: tasks.data,
      states: states.data,
      labels: labels.data,
      people: people.data,
      actions,
      taskHref,
      openTask,
      notify: setNotice,
    };
  }, [actions, canWrite, currentUserId, filterContext, labels.data, openTask, people.data, project, query.filters, states.data, taskHref, tasks.data]);

  const failed = tasks.isError || states.isError || labels.isError || people.isError;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FilterBar
        projectId={project.id}
        query={query}
        states={states.data ?? []}
        labels={labels.data ?? []}
        people={people.data ?? []}
        currentUserId={currentUserId}
        shown={visibleTasks.length}
        total={tasks.data?.length ?? 0}
        onChange={changeQuery}
        notify={setNotice}
      />
      {tasks.data && states.data && (
        <BoardToolbar
          tasks={tasks.data}
          states={states.data}
          currentUserId={currentUserId}
          query={query}
          onChange={changeQuery}
        />
      )}
      {tasks.data?.length === TRUNCATED_AT && (
        <p className="border-b px-3 py-1 text-xs text-muted-foreground">{t.tasks.truncated}</p>
      )}
      {value && model && tasks.data && tasks.data.length > 0 && visibleTasks.length === 0 && (
        <p role="status" className="border-b px-3 py-1.5 text-xs text-muted-foreground">{t.filters.noResults}</p>
      )}

      {failed && (
        <div className="space-y-2 p-4 text-sm">
          <p role="alert">{t.tasks.loadError}</p>
          <button
            onClick={() => {
              void tasks.refetch();
              void states.refetch();
              void labels.refetch();
              void people.refetch();
            }}
            className="underline"
          >
            {t.common.retry}
          </button>
        </div>
      )}
      {!value && !failed && <BoardSkeleton />}

      {value && model && (
        <ProjectContextProvider value={value}>
          {query.display.layout === "calendar" ? (
            <TaskCalendar tasks={visibleTasks} />
          ) : (
            <TaskGroups
              layout={query.display.layout}
              model={model}
              orderBy={query.display.orderBy}
              groupBy={query.display.groupBy}
              composerKey={composerKey}
              setComposerKey={setComposerKey}
            />
          )}
          {seq && <TaskPanel key={seq} seq={seq} onClose={closeTask} />}
        </ProjectContextProvider>
      )}

      {notice && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-30 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg"
        >
          {notice.text}
          {notice.undo && (
            <button
              onClick={() => {
                notice.undo?.();
                setNotice(null);
              }}
              className="font-medium underline"
            >
              {t.tasks.undo}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
