"use client";

import { Archive, Check, Copy, ExternalLink, Link2, Pencil, UserMinus, UserPlus } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PRIORITIES, type Priority } from "@/lib/tasks/filters";
import type { TaskListItem } from "@/lib/tasks/queries";
import { t } from "@/lib/strings-pt";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { useProject } from "./project-context";
import { PriorityIcon } from "./task-badges";

const strings = t.tasks.menu;

export type MenuAnchor = { x: number; y: number };

/**
 * Menu do card (botão direito ou "⋯"): mudar estado e prioridade, atribuir a si,
 * renomear, copiar link e arquivar sem abrir a task. Tudo passa pelas mesmas
 * ações do board, então vale a mesma regra do servidor.
 */
export function TaskCardMenu({
  task,
  anchor,
  onClose,
  onRename,
}: {
  task: TaskListItem;
  anchor: MenuAnchor;
  onClose: () => void;
  onRename: () => void;
}) {
  const { project, states, actions, currentUserId, canWrite, taskHref, openTask, notify } = useProject();
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(anchor);
  const ref = `${project.identifier}-${task.sequence_id}`;
  const assignedToMe = task.task_assignees.some((row) => row.user_id === currentUserId);

  // Cabe na tela: encosta na borda em vez de sair dela.
  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    const { width, height } = element.getBoundingClientRect();
    setPosition({
      x: Math.max(8, Math.min(anchor.x, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(anchor.y, window.innerHeight - height - 8)),
    });
    element.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
  }, [anchor]);

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) onClose();
    };
    const onScroll = () => onClose();
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [onClose]);

  function onKeyDown(event: React.KeyboardEvent) {
    // O portal ainda borbulha pelo card no React: sem isto, Espaco e Enter iniciariam o arrasto.
    event.stopPropagation();
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    }
  }

  /** Copia titulo, descricao, prioridade, prazo, responsaveis e labels para o fim da mesma coluna. */
  async function duplicate() {
    const { data, error } = await createClient().from("tasks").select("description_md").eq("id", task.id).maybeSingle();
    if (error || !data) {
      notify({ text: strings.duplicateFailed });
      return;
    }
    actions.create({
      title: strings.copyTitle(task.title).slice(0, 300),
      stateId: task.state_id,
      parentId: task.parent_id ?? undefined,
      priority: task.priority,
      dueDate: task.due_date ?? undefined,
      assigneeIds: task.task_assignees.map((row) => row.user_id),
      labelIds: task.task_labels.map((row) => row.label_id),
      ...(data.description_md && { descriptionMd: data.description_md }),
    });
    notify({ text: strings.duplicated(ref) });
  }

  const run = (action: () => void) => () => {
    action();
    onClose();
  };

  const item = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus:bg-muted";
  const heading = "px-2 pt-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground";

  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label={strings.open(ref)}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
      style={{ left: position.x, top: position.y }}
      className="card-in fixed z-50 max-h-[min(32rem,calc(100vh-1rem))] w-56 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-xl"
    >
      <button role="menuitem" className={item} onClick={run(() => openTask(task.sequence_id))}>
        <ExternalLink className="size-4 text-muted-foreground" aria-hidden />
        {strings.openTask}
      </button>
      {canWrite && (
        <button role="menuitem" className={item} onClick={run(onRename)}>
          <Pencil className="size-4 text-muted-foreground" aria-hidden />
          {strings.rename}
        </button>
      )}
      {canWrite && (
        <button role="menuitem" className={item} onClick={run(() => void duplicate())}>
          <Copy className="size-4 text-muted-foreground" aria-hidden />
          {strings.duplicate}
        </button>
      )}

      {canWrite && (
        <>
          <div className={heading} aria-hidden>{strings.moveTo}</div>
          {states.map((state) => {
            const current = state.id === task.state_id;
            return (
              <button
                key={state.id}
                role="menuitemradio"
                aria-checked={current}
                className={cn(item, current && "font-medium")}
                onClick={run(() => {
                  if (!current) actions.move(task.id, state.id, null, null);
                })}
              >
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: state.color ?? undefined }} />
                <span className="flex-1 truncate">{state.name}</span>
                {current && <Check className="size-4 text-primary" aria-label={strings.current} />}
              </button>
            );
          })}

          <div className={heading} aria-hidden>{strings.priority}</div>
          {PRIORITIES.map((priority: Priority) => {
            const current = priority === task.priority;
            return (
              <button
                key={priority}
                role="menuitemradio"
                aria-checked={current}
                className={cn(item, current && "font-medium")}
                onClick={run(() => {
                  if (!current) actions.update(task.id, { priority });
                })}
              >
                <PriorityIcon priority={priority} />
                <span className="flex-1">{t.tasks.priorities[priority]}</span>
                {current && <Check className="size-4 text-primary" aria-label={strings.current} />}
              </button>
            );
          })}
          <div className="my-1 border-t" />
          <button
            role="menuitem"
            className={item}
            onClick={run(() => actions.setAssignee(task, currentUserId, !assignedToMe))}
          >
            {assignedToMe ? (
              <UserMinus className="size-4 text-muted-foreground" aria-hidden />
            ) : (
              <UserPlus className="size-4 text-muted-foreground" aria-hidden />
            )}
            {assignedToMe ? strings.unassignMe : strings.assignMe}
          </button>
        </>
      )}

      <button
        role="menuitem"
        className={item}
        onClick={run(() => {
          const url = new URL(taskHref(task.sequence_id), window.location.origin).toString();
          void navigator.clipboard?.writeText(url).then(() => notify({ text: strings.copied }));
        })}
      >
        <Link2 className="size-4 text-muted-foreground" aria-hidden />
        {strings.copyLink}
      </button>

      {canWrite && (
        <button
          role="menuitem"
          className={cn(item, "text-destructive")}
          onClick={run(() => {
            actions.archive(task.id);
            notify({ text: t.tasks.archived, undo: () => actions.unarchive(task.id) });
          })}
        >
          <Archive className="size-4" aria-hidden />
          {strings.archive}
        </button>
      )}
    </div>,
    document.body,
  );
}
