"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronRight, ChevronsLeft, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/lib/strings-pt";
import {
  ALL_LANE,
  COLUMN_PREFIX,
  cellKey,
  closedByDefault,
  containerOf,
  laneOfKey,
  planDrop,
  previewMove,
  restOfKey,
  type Columns,
} from "@/lib/tasks/columns";
import { NONE, type Layout, type OrderBy, type Priority } from "@/lib/tasks/filters";
import type { Column, GroupModel, Lane } from "@/lib/tasks/grouping";
import type { TaskListItem } from "@/lib/tasks/queries";
import { cn } from "@/lib/utils";
import { useProject } from "./project-context";
import { useCollapsedColumns } from "./use-collapsed-columns";
import { QuickCreate } from "./quick-create";
import { TaskBoardCard, TaskListRow } from "./task-card";
import { isTempId } from "./use-project-data";

const PAGE_SIZE = 50;

/** Sobre um card e a coluna dele ao mesmo tempo, vale o card. Teclado nao tem ponteiro. */
const collisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  if (hits.length === 0) return closestCorners(args);
  const cards = hits.filter((hit) => !String(hit.id).startsWith(COLUMN_PREFIX));
  return cards.length > 0 ? cards : hits;
};

/**
 * O `over` do dnd-kit so atualiza depois de renderizar. Quem solta logo depois de
 * mover recebe o alvo anterior, e o movimento se perde. O ponto real da soltura decide.
 */
function dropTargetAt(point: { x: number; y: number } | null): string | null {
  if (!point) return null;
  for (const element of document.elementsFromPoint(point.x, point.y)) {
    const target = element.closest<HTMLElement>("[data-drop-id]");
    if (target?.dataset.dropId) return target.dataset.dropId;
  }
  return null;
}

const orNull = (lane: string) => (lane === NONE ? null : lane);

export function TaskGroups({
  layout,
  model,
  orderBy,
  groupBy,
  composerKey,
  setComposerKey,
}: {
  layout: Layout;
  model: GroupModel;
  orderBy: OrderBy;
  groupBy: string;
  composerKey: string | null;
  setComposerKey: (key: string | null) => void;
}) {
  const { project, canWrite, tasks, states, actions } = useProject();
  const collapsedColumns = useCollapsedColumns(project.id);
  const [draft, setDraft] = useState<Columns | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [collapsedLanes, setCollapsedLanes] = useState<ReadonlySet<string>>(new Set());

  const byId = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const columns = draft ?? model.cells;
  const releasedAt = useRef<{ x: number; y: number } | null>(null);

  // Captura: roda antes de o dnd-kit encerrar o arrasto. Teclado nao passa por aqui.
  useEffect(() => {
    const onDown = () => {
      releasedAt.current = null;
    };
    const onUp = (event: PointerEvent) => {
      releasedAt.current = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
    };
  }, []);

  const hasLanes = model.lanes[0]?.key !== ALL_LANE;
  const reorderable = orderBy === "manual" && model.columnsAreStates;
  const defaultStateId = (states.find((state) => state.is_default) ?? states[0])?.id ?? "";

  // So o board sem raias recolhe colunas. Com o composer aberto, a coluna fica aberta.
  const collapsible = layout === "board" && !hasLanes;
  const narrowColumns = new Set(
    model.columns
      .filter((column) => {
        if (!collapsible) return false;
        const key = cellKey(ALL_LANE, column.key);
        const composerOpen = composerKey === key || composerKey === `${key}${END}`;
        return !composerOpen && collapsedColumns.isCollapsed(column.key, closedByDefault(column, states));
      })
      .map((column) => column.key),
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragStart({ active }: DragStartEvent) {
    setActiveId(String(active.id));
    setDraft(model.cells);
  }

  function handleDragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    setDraft(
      (current) =>
        current && previewMove(current, String(active.id), String(over.id), PAGE_SIZE, model.lockLane, narrowColumns),
    );
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    const cardId = String(active.id);
    setActiveId(null);
    setDraft(null);
    const overId = dropTargetAt(releasedAt.current) ?? (over ? String(over.id) : null);
    if (!overId) return;

    const task = byId.get(restOfKey(cardId));
    if (!task) return;

    const plan = planDrop({
      columns: draft ?? model.cells,
      base: model.cells,
      cardId,
      overId,
      taskStateId: task.state_id,
      visibleLimit: PAGE_SIZE,
      lockLane: model.lockLane,
      reorderable,
    });
    if (!plan) return;

    if (plan.move) actions.move(task.id, plan.move.stateId, plan.move.prevId, plan.move.nextId);
    if (!plan.lane) return;
    const { from, to } = plan.lane;
    if (groupBy === "assignee") actions.reassign(task, orNull(from), orNull(to));
    else if (groupBy === "label") actions.swapLabel(task, orNull(from), orNull(to));
    else if (groupBy === "priority") actions.update(task.id, { priority: to as Priority });
  }

  const laneLabel = (key: string) => model.lanes.find((lane) => lane.key === key)?.label ?? "";
  const columnLabel = (key: string) => model.columns.find((column) => column.key === key)?.label ?? "";
  const cellLabel = (key: string) =>
    [laneLabel(laneOfKey(key)), columnLabel(restOfKey(key))].filter(Boolean).join(", ");

  const taskTitle = (id: string | number) => {
    const task = byId.get(restOfKey(String(id)));
    return task ? `${project.identifier}-${task.sequence_id}` : "";
  };
  const groupOf = (id: string | number | undefined) =>
    id === undefined ? "" : cellLabel(containerOf(String(id), columns) ?? ":");

  const active = activeId ? byId.get(restOfKey(activeId)) : undefined;
  const Card = layout === "board" ? TaskBoardCard : TaskListRow;

  return (
    <DndContext
      id={`tasks-${project.id}`}
      sensors={canWrite ? sensors : undefined}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setActiveId(null);
        setDraft(null);
      }}
      accessibility={{
        screenReaderInstructions: { draggable: t.tasks.dragHint.instructions },
        announcements: {
          onDragStart: ({ active: item }) => t.tasks.dragHint.picked(taskTitle(item.id)),
          onDragOver: ({ active: item, over }) => t.tasks.dragHint.over(taskTitle(item.id), groupOf(over?.id)),
          onDragEnd: ({ active: item, over }) => t.tasks.dragHint.dropped(taskTitle(item.id), groupOf(over?.id)),
          onDragCancel: ({ active: item }) => t.tasks.dragHint.cancelled(taskTitle(item.id)),
        },
      }}
    >
      {layout === "board" && hasLanes ? (
        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-3">
          {model.lanes.map((lane) => {
            const count = new Set(model.columns.flatMap((column) => columns[cellKey(lane.key, column.key)] ?? [])).size;
            const collapsed = collapsedLanes.has(lane.key);
            return (
              <section key={lane.key} aria-label={lane.label} className="w-max min-w-full">
                <header className="sticky left-0 z-[5] flex w-fit items-center gap-2 pb-1.5 text-sm font-medium">
                  <button
                    onClick={() =>
                      setCollapsedLanes((current) => {
                        const next = new Set(current);
                        if (!next.delete(lane.key)) next.add(lane.key);
                        return next;
                      })
                    }
                    aria-expanded={!collapsed}
                    aria-label={collapsed ? t.tasks.expand(lane.label) : t.tasks.collapse(lane.label)}
                    className="flex size-6 items-center justify-center rounded hover:bg-muted"
                  >
                    {collapsed ? <ChevronRight className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
                  </button>
                  {lane.color && <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: lane.color }} />}
                  <h2>{lane.label}</h2>
                  <span className="text-xs font-normal text-muted-foreground">{count}</span>
                </header>
                {!collapsed && (
                  <div className="flex gap-3">
                    {model.columns.map((column) => (
                      <Group
                        key={column.key}
                        layout={layout}
                        lane={lane}
                        column={column}
                        ids={columns[cellKey(lane.key, column.key)] ?? []}
                        byId={byId}
                        defaultStateId={defaultStateId}
                        composerKey={composerKey}
                        setComposerKey={setComposerKey}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div
          className={cn(
            "flex min-h-0 flex-1 p-3",
            layout === "board" ? "gap-3 overflow-x-auto" : "flex-col gap-3 overflow-y-auto",
            // No celular, uma coluna por vez, deslizando. Durante o arrasto o encaixe sai,
            // para a rolagem automatica do dnd-kit andar livre.
            layout === "board" && activeId === null && "max-md:snap-x max-md:snap-mandatory max-md:scroll-px-[7.5vw] max-md:px-[7.5vw]",
          )}
        >
          {model.lanes.flatMap((lane) =>
            model.columns.map((column) => (
              <Group
                key={cellKey(lane.key, column.key)}
                layout={layout}
                lane={lane}
                column={column}
                ids={columns[cellKey(lane.key, column.key)] ?? []}
                byId={byId}
                defaultStateId={defaultStateId}
                composerKey={composerKey}
                setComposerKey={setComposerKey}
                collapse={collapsible ? collapsedColumns : undefined}
                narrow={collapsible && narrowColumns.has(column.key)}
                dragging={activeId !== null}
              />
            )),
          )}
        </div>
      )}
      <DragOverlay dropAnimation={{ duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}>
        {active ? <Card task={active} overlay /> : null}
      </DragOverlay>
    </DndContext>
  );
}

const END = "#fim";

function Group({
  layout,
  lane,
  column,
  ids,
  byId,
  defaultStateId,
  composerKey,
  setComposerKey,
  collapse,
  narrow = false,
  dragging,
}: {
  layout: Layout;
  lane: Lane;
  column: Column;
  ids: string[];
  byId: Map<string, TaskListItem>;
  defaultStateId: string;
  composerKey: string | null;
  setComposerKey: (key: string | null) => void;
  collapse?: ReturnType<typeof useCollapsedColumns>;
  /** Recolhida: so a faixa estreita, que recebe o card sem abrir (abrir mexia o board todo). */
  narrow?: boolean;
  dragging?: boolean;
}) {
  const { canWrite, states } = useProject();
  const key = cellKey(lane.key, column.key);
  const title = column.label || lane.label || t.filters.all;
  const color = column.color ?? lane.color;
  const composerOpen = composerKey === key || composerKey === `${key}${END}`;
  const composerAtEnd = composerKey === `${key}${END}`;
  const { setNodeRef, isOver } = useDroppable({ id: `${COLUMN_PREFIX}${key}` });
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [collapsed, setCollapsed] = useState(false);
  const visible = ids.slice(0, limit);
  const remaining = ids.length - visible.length;
  const isBoard = layout === "board";
  const isCollapsed = !isBoard && collapsed && !composerOpen;

  const closedAtFirst = closedByDefault(column, states);
  const tint = color ? { backgroundColor: `color-mix(in oklch, ${color} 7%, var(--muted))` } : undefined;
  const composer = composerOpen && (
    <QuickCreate stateId={column.stateId ?? defaultStateId} preset={lane.preset} onClose={() => setComposerKey(null)} />
  );

  if (isBoard && narrow) {
    return (
      <section
        ref={setNodeRef}
        data-drop-id={`${COLUMN_PREFIX}${key}`}
        aria-label={title}
        className={cn("flex w-11 shrink-0 flex-col rounded-lg bg-muted/50 transition-colors max-md:snap-start", isOver && "drop-target")}
        style={tint}
      >
        <button
          onClick={() => collapse?.toggle(column.key, closedAtFirst)}
          aria-expanded={false}
          aria-label={t.tasks.expand(title)}
          title={t.tasks.board.collapsedHint(title, ids.length)}
          className="flex flex-1 flex-col items-center gap-2 rounded-lg py-3 hover:bg-foreground/5"
        >
          {color && <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />}
          <span className="rounded-full bg-background/70 px-1.5 text-xs tabular-nums text-muted-foreground">{ids.length}</span>
          <span className="text-sm font-medium [writing-mode:vertical-rl]">{title}</span>
        </button>
      </section>
    );
  }

  return (
    <section
      ref={setNodeRef}
      data-drop-id={`${COLUMN_PREFIX}${key}`}
      aria-label={title}
      className={cn(
        "flex min-h-0 flex-col rounded-lg bg-muted/50 transition-colors",
        isBoard ? "w-72 shrink-0 max-md:w-[85vw] max-md:snap-center" : "w-full shrink-0",
        isOver && "drop-target",
      )}
      style={isBoard ? tint : undefined}
    >
      <header
        className="flex items-center gap-2 rounded-t-lg border-t-[3px] border-transparent px-2.5 py-2 text-sm font-medium"
        style={color && isBoard ? { borderTopColor: color } : undefined}
      >
        {!isBoard && (
          <button
            onClick={() => setCollapsed((value) => !value)}
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? t.tasks.expand(title) : t.tasks.collapse(title)}
            className="flex size-6 items-center justify-center rounded hover:bg-muted"
          >
            {isCollapsed ? <ChevronRight className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
          </button>
        )}
        {color && <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />}
        <h2 className="truncate">{title}</h2>
        <span className="rounded-full bg-background/70 px-1.5 text-xs font-normal tabular-nums text-muted-foreground">{ids.length}</span>
        <span className="ml-auto flex items-center">
          {collapse && (
            <button
              onClick={() => collapse.toggle(column.key, closedAtFirst)}
              aria-expanded
              aria-label={t.tasks.collapse(title)}
              title={t.tasks.collapse(title)}
              className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
            >
              <ChevronsLeft className="size-4" aria-hidden />
            </button>
          )}
          {canWrite && (
            <button
              onClick={() => setComposerKey(composerKey === key ? null : key)}
              aria-label={`${t.tasks.add}: ${[lane.label, column.label].filter(Boolean).join(", ") || title}`}
              title={t.tasks.addShortcut}
              className="flex size-6 items-center justify-center rounded hover:bg-foreground/5"
            >
              <Plus className="size-4" aria-hidden />
            </button>
          )}
        </span>
      </header>

      {!isCollapsed && (
        <div
          className={cn(
            "flex min-h-12 flex-1 flex-col px-1.5 pb-1.5",
            isBoard ? "gap-1.5 overflow-y-auto" : "divide-y overflow-hidden rounded-md",
          )}
        >
          {!composerAtEnd && composer}
          <SortableContext items={visible} strategy={verticalListSortingStrategy}>
            {visible.map((id) => {
              const task = byId.get(restOfKey(id));
              return task ? <SortableTask key={id} cardId={id} task={task} layout={layout} /> : null;
            })}
          </SortableContext>
          {ids.length === 0 && !composerOpen && (
            isBoard ? (
              <p
                className={cn(
                  "flex min-h-20 items-center justify-center rounded-md border-2 border-dashed border-foreground/10 px-2 text-center text-xs text-muted-foreground transition-colors",
                  isOver && "border-primary/50 text-foreground",
                )}
              >
                {isOver ? t.tasks.board.dropHere : dragging ? t.tasks.board.dropHere : t.tasks.board.emptyColumn}
              </p>
            ) : (
              <p className="px-2 py-2 text-center text-xs text-muted-foreground">{t.tasks.empty}</p>
            )
          )}
          {remaining > 0 && (
            <button
              onClick={() => setLimit((value) => value + PAGE_SIZE)}
              className="rounded-md py-1.5 text-xs text-muted-foreground hover:bg-muted"
            >
              {t.tasks.loadMore(Math.min(remaining, PAGE_SIZE))}
            </button>
          )}
          {composerAtEnd && composer}
          {isBoard && canWrite && !composerOpen && (
            <button
              onClick={() => setComposerKey(`${key}${END}`)}
              aria-label={t.tasks.board.addAtEndLabel(title)}
              className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
            >
              <Plus className="size-3.5" aria-hidden />
              {t.tasks.board.addAtEnd}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function SortableTask({ cardId, task, layout }: { cardId: string; task: TaskListItem; layout: Layout }) {
  const { canWrite } = useProject();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: cardId,
    disabled: !canWrite || isTempId(task.id),
  });
  const Card = layout === "board" ? TaskBoardCard : TaskListRow;

  return (
    <div
      ref={setNodeRef}
      data-drop-id={cardId}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      role="group"
      className={cn(
        "touch-manipulation rounded-lg",
        canWrite && "cursor-grab select-none",
        isDragging && "opacity-30 outline-2 outline-dashed outline-primary/40 [&>article]:shadow-none",
      )}
    >
      <Card task={task} />
    </div>
  );
}
