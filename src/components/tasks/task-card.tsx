"use client";

import { ListTree, MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { todayIso } from "@/lib/dates";
import { initials } from "@/lib/people";
import { isOpenGroup } from "@/lib/tasks/filters";
import { t } from "@/lib/strings-pt";
import type { TaskListItem } from "@/lib/tasks/queries";
import { cn } from "@/lib/utils";
import { useProject } from "./project-context";
import { DueBadge, PriorityBadge, PriorityIcon } from "./task-badges";
import { CardCover, useHoverPreview } from "./task-card-extras";
import { TaskCardMenu, type MenuAnchor } from "./task-card-menu";
import { isTempId } from "./use-project-data";

export { PriorityIcon };

export { initials };

export function TaskRef({ task }: { task: Pick<TaskListItem, "id" | "sequence_id"> }) {
  const { project } = useProject();
  return (
    <span title={t.tasks.badges.ref} className="shrink-0 font-mono text-xs text-muted-foreground">
      {project.identifier}-{isTempId(task.id) ? "…" : task.sequence_id}
    </span>
  );
}

function TaskMeta({ task }: { task: TaskListItem }) {
  const { people, labels, tasks, states } = useProject();
  const subtasks = tasks.filter((other) => other.parent_id === task.id);
  const done = subtasks.filter((other) => other.completed_at).length;
  const taskLabels = task.task_labels
    .map((row) => labels.find((label) => label.id === row.label_id))
    .filter((label) => label !== undefined);
  const assignees = task.task_assignees
    .map((row) => people.find((person) => person.userId === row.user_id))
    .filter((person) => person !== undefined);
  const group = states.find((state) => state.id === task.state_id)?.group;

  return (
    <>
      {taskLabels.map((label) => (
        <span key={label.id} title={label.name} className="flex max-w-28 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px]">
          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: label.color ?? undefined }} />
          <span className="truncate">{label.name}</span>
        </span>
      ))}
      {task.due_date && <DueBadge date={task.due_date} today={todayIso()} open={isOpenGroup(group)} />}
      {subtasks.length > 0 && (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ListTree className="size-3.5" aria-label={t.tasks.detail.subtasks} />
          <span aria-hidden className="h-1 w-10 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-emerald-500 transition-[width] duration-300"
              style={{ width: `${(done / subtasks.length) * 100}%` }}
            />
          </span>
          {t.tasks.detail.progress(done, subtasks.length)}
        </span>
      )}
      {assignees.length > 0 && (
        <span className="ml-auto flex -space-x-1" title={t.tasks.badges.assignees(assignees.map((person) => person.name).join(", "))}>
          {assignees.map((person) => (
            <span
              key={person.userId}
              title={person.name}
              className="flex size-6 items-center justify-center rounded-full border border-card bg-secondary text-[10px] font-medium text-secondary-foreground"
            >
              {initials(person.name)}
            </span>
          ))}
        </span>
      )}
    </>
  );
}

/** Link de verdade: Ctrl+clique abre em outra aba. O clique simples abre o painel. */
function TaskLink({ task, className }: { task: TaskListItem; className?: string }) {
  const { taskHref, openTask } = useProject();
  if (isTempId(task.id)) return <span className={className}>{task.title}</span>;
  return (
    <a
      href={taskHref(task.sequence_id)}
      draggable={false}
      className={cn("hover:underline", className)}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        openTask(task.sequence_id);
      }}
    >
      {task.title}
    </a>
  );
}

/** Menu do card e o modo de renomear, compartilhados pelo card do board e pela linha da lista. */
function useCardMenu(task: TaskListItem) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const [renaming, setRenaming] = useState(false);
  const usable = !isTempId(task.id);
  const menu =
    anchor && usable ? (
      <TaskCardMenu task={task} anchor={anchor} onClose={() => setAnchor(null)} onRename={() => setRenaming(true)} />
    ) : null;
  return {
    menu,
    renaming,
    stopRenaming: () => setRenaming(false),
    onContextMenu: (event: React.MouseEvent) => {
      if (!usable || event.shiftKey) return;
      event.preventDefault();
      setAnchor({ x: event.clientX, y: event.clientY });
    },
    trigger: usable ? (
      <MenuTrigger task={task} open={Boolean(anchor)} onOpen={(point) => setAnchor(point)} />
    ) : null,
  };
}

function MenuTrigger({ task, open, onOpen }: { task: TaskListItem; open: boolean; onOpen: (point: MenuAnchor) => void }) {
  const { project } = useProject();
  return (
    <button
      type="button"
      aria-label={t.tasks.menu.open(`${project.identifier}-${task.sequence_id}`)}
      aria-haspopup="menu"
      aria-expanded={open}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        onOpen({ x: box.left, y: box.bottom + 4 });
      }}
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100",
        open ? "opacity-100" : "opacity-0 group-hover:opacity-100",
      )}
    >
      <MoreHorizontal className="size-4" aria-hidden />
    </button>
  );
}

function RenameField({ task, onDone }: { task: TaskListItem; onDone: () => void }) {
  const { actions } = useProject();
  const save = (value: string) => {
    const title = value.trim();
    if (title && title !== task.title) actions.update(task.id, { title });
    onDone();
  };
  return (
    <input
      autoFocus
      defaultValue={task.title}
      maxLength={300}
      aria-label={t.tasks.menu.renameLabel}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") save(event.currentTarget.value);
        if (event.key === "Escape") onDone();
      }}
      onBlur={(event) => save(event.target.value)}
      className="w-full rounded-md border border-input bg-background px-2 py-1 text-sm font-medium"
    />
  );
}

export function TaskBoardCard({ task, overlay }: { task: TaskListItem; overlay?: boolean }) {
  const { project } = useProject();
  const { menu, renaming, stopRenaming, onContextMenu, trigger } = useCardMenu(task);
  const hover = useHoverPreview(task.id, `${project.identifier}-${task.sequence_id}`, !overlay && !isTempId(task.id) && !menu && !renaming);
  return (
    <article
      {...hover.handlers}
      onContextMenu={overlay ? undefined : onContextMenu}
      className={cn(
        "group card-in space-y-2 rounded-lg border bg-card p-3 text-card-foreground shadow-xs transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-px hover:border-foreground/20 hover:shadow-md",
        overlay && "rotate-2 scale-[1.03] cursor-grabbing border-primary/40 shadow-2xl ring-1 ring-primary/20",
        isTempId(task.id) && "opacity-60",
      )}
    >
      {task.cover_path && <CardCover path={task.cover_path} title={task.title} />}
      <div className="flex items-center justify-between gap-2">
        <TaskRef task={task} />
        <span className="flex items-center gap-1">
          <PriorityBadge priority={task.priority} />
          {!overlay && trigger}
        </span>
      </div>
      {renaming ? (
        <RenameField task={task} onDone={stopRenaming} />
      ) : (
        <TaskLink task={task} className="block text-sm font-medium leading-snug wrap-anywhere" />
      )}
      <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
        <TaskMeta task={task} />
      </div>
      {menu}
      {hover.preview}
    </article>
  );
}

export function TaskListRow({ task, overlay }: { task: TaskListItem; overlay?: boolean }) {
  const { menu, renaming, stopRenaming, onContextMenu, trigger } = useCardMenu(task);
  return (
    <article
      onContextMenu={overlay ? undefined : onContextMenu}
      className={cn(
        "group flex min-h-10 flex-wrap items-center gap-x-2 gap-y-1 bg-card px-3 py-1.5 text-card-foreground transition-colors hover:bg-muted/40",
        overlay && "rounded-md border border-primary/40 shadow-2xl",
        isTempId(task.id) && "opacity-60",
      )}
    >
      <TaskRef task={task} />
      {renaming ? (
        <span className="min-w-40 flex-1">
          <RenameField task={task} onDone={stopRenaming} />
        </span>
      ) : (
        <TaskLink task={task} className="min-w-40 flex-1 truncate text-sm font-medium" />
      )}
      <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
        <PriorityBadge priority={task.priority} />
        <TaskMeta task={task} />
      </div>
      {!overlay && trigger}
      {menu}
    </article>
  );
}
