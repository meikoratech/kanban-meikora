"use client";

import { DateField } from "@/components/forms/date-field";
import { Archive, ArchiveRestore, Check, Copy, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/lib/strings-pt";
import type { TaskDetail } from "@/lib/tasks/queries";
import { cn } from "@/lib/utils";
import { useProject } from "./project-context";
import { QuickCreate } from "./quick-create";
import { TaskTimeline } from "./task-timeline";
import { initials, PriorityIcon, TaskRef } from "./task-card";
import { useTaskDetail, useTaskHistoryActions, type Priority } from "./use-project-data";

const strings = t.tasks.detail;
const DescriptionEditor = dynamic(() => import("./rich-text").then((module) => module.DescriptionEditor), {
  ssr: false,
  loading: () => <div className="min-h-40 rounded-md border border-input bg-background" />,
});
const AUTOSAVE_MS = 800;
const priorities: Priority[] = ["none", "low", "medium", "high", "urgent"];
const fieldClass = "w-full rounded-md border border-input bg-background p-2 text-sm disabled:opacity-60";

/**
 * Texto com autosave depois da pausa de digitacao. O que chega do servidor so
 * substitui o rascunho quando nao ha nada pendente, para nao apagar o que se digita.
 */
function useAutosaveText(serverValue: string, save: (value: string) => void) {
  const [draft, setDraft] = useState(serverValue);
  const [lastServer, setLastServer] = useState(serverValue);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ draft, save });

  useEffect(() => {
    latest.current = { draft, save };
  });

  if (serverValue !== lastServer) {
    setLastServer(serverValue);
    if (draft === lastServer) setDraft(serverValue);
  }

  function flush() {
    if (!pending.current) return;
    clearTimeout(pending.current);
    pending.current = null;
    latest.current.save(latest.current.draft);
  }

  function change(value: string) {
    setDraft(value);
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => {
      pending.current = null;
      latest.current.save(latest.current.draft);
    }, AUTOSAVE_MS);
  }

  // Fechar o painel nao pode perder o que estava esperando a pausa.
  useEffect(
    () => () => {
      if (!pending.current) return;
      clearTimeout(pending.current);
      latest.current.save(latest.current.draft);
    },
    [],
  );

  return { draft, change, flush, reset: () => setDraft(lastServer) };
}

function CopyRef({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      aria-label={copied ? strings.copied : strings.copy}
      title={copied ? strings.copied : strings.copy}
      className="flex size-7 items-center justify-center rounded-md hover:bg-muted"
    >
      {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
    </button>
  );
}

function ToggleChip({
  pressed,
  disabled,
  onClick,
  children,
}: {
  pressed: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex max-w-full items-center gap-1.5 rounded-full border px-2 py-1 text-xs disabled:cursor-default",
        pressed ? "border-foreground/40 bg-accent font-medium" : "border-input text-muted-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

export function TaskPanel({ seq, onClose }: { seq: number; onClose: () => void }) {
  const { project } = useProject();
  const detail = useTaskDetail(project.id, seq);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <>
      <div aria-hidden onClick={onClose} className="fixed inset-0 z-10 bg-black/20 dark:bg-black/50" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${project.identifier}-${seq}`}
        className="fixed inset-y-0 right-0 z-20 flex w-full max-w-xl flex-col border-l bg-background shadow-xl"
      >
        <header className="flex items-center gap-1 border-b px-3 py-2">
          <span className="font-mono text-sm">{project.identifier}-{seq}</span>
          <CopyRef value={`${project.identifier}-${seq}`} />
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label={strings.close}
            className="ml-auto flex size-8 items-center justify-center rounded-md hover:bg-muted"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>
        {detail.isPending && <p className="p-4 text-sm text-muted-foreground">{t.common.loading}</p>}
        {detail.isError && (
          <div className="space-y-2 p-4 text-sm">
            <p role="alert">{t.tasks.loadError}</p>
            <button onClick={() => detail.refetch()} className="underline">{t.common.retry}</button>
          </div>
        )}
        {detail.isSuccess && !detail.data && <p className="p-4 text-sm">{strings.notFound}</p>}
        {detail.data && <TaskForm key={detail.data.id} task={detail.data} onClose={onClose} />}
      </aside>
    </>
  );
}

function TaskForm({ task, onClose }: { task: TaskDetail; onClose: () => void }) {
  const { project, canWrite, tasks, states, labels, people, actions, openTask, taskHref, notify } = useProject();
  const historyActions = useTaskHistoryActions(project.id, task.sequence_id, task.id);

  const title = useAutosaveText(task.title, (value) => {
    const clean = value.trim();
    if (clean && clean !== task.title) actions.update(task.id, { title: clean });
  });

  const assigned = new Set(task.task_assignees.map((row) => row.user_id));
  const attached = new Set(task.task_labels.map((row) => row.label_id));
  const assignable = people.filter((person) => person.hasAccess || assigned.has(person.userId));
  const mentionPeople = useMemo(
    () => people.filter((person) => person.hasAccess).map((person) => ({ userId: person.userId, name: person.name })),
    [people],
  );
  const subtasks = tasks.filter((other) => other.parent_id === task.id);
  const doneCount = subtasks.filter((other) => other.completed_at).length;
  const parent = task.parent_id ? tasks.find((other) => other.id === task.parent_id) : undefined;
  const defaultState = states.find((state) => state.is_default) ?? states[0];
  const doneState = states.find((state) => state.group === "completed");
  const archived = Boolean(task.archived_at);
  const editable = canWrite && !archived;

  return (
    <div className="flex-1 space-y-5 overflow-y-auto p-4">
      {archived && (
        <div className="flex items-center justify-between gap-2 rounded-md bg-muted p-2 text-sm">
          {strings.archivedBanner}
          {canWrite && (
            <button onClick={() => actions.unarchive(task.id)} className="flex items-center gap-1 underline">
              <ArchiveRestore className="size-4" aria-hidden />
              {strings.restore}
            </button>
          )}
        </div>
      )}

      {parent && (
        <p className="text-xs text-muted-foreground">
          {strings.subtaskOf}{" "}
          <a
            href={taskHref(parent.sequence_id)}
            onClick={(event) => {
              event.preventDefault();
              openTask(parent.sequence_id);
            }}
            className="underline"
          >
            {project.identifier}-{parent.sequence_id} {parent.title}
          </a>
        </p>
      )}

      <label className="block">
        <span className="sr-only">{strings.title}</span>
        <input
          value={title.draft}
          disabled={!editable}
          maxLength={300}
          onChange={(event) => title.change(event.target.value)}
          onBlur={() => {
            title.flush();
            if (!title.draft.trim()) title.reset();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          className="w-full rounded-md border border-transparent bg-transparent px-1 py-1 text-lg font-semibold hover:border-input focus:border-input disabled:opacity-80"
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-xs font-medium">
          <span className="flex h-4 items-center">{strings.state}</span>
          <select
            value={task.state_id}
            disabled={!editable}
            onChange={(event) => actions.move(task.id, event.target.value, null, null)}
            className={fieldClass}
          >
            {states.map((state) => (
              <option key={state.id} value={state.id}>{state.name}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs font-medium">
          <span className="flex h-4 items-center gap-1">{strings.priority} <PriorityIcon priority={task.priority} /></span>
          <select
            value={task.priority}
            disabled={!editable}
            onChange={(event) => actions.update(task.id, { priority: event.target.value as Priority })}
            className={fieldClass}
          >
            {priorities.map((priority) => (
              <option key={priority} value={priority}>{t.tasks.priorities[priority]}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs font-medium">
          <span className="flex h-4 items-center">{strings.due}</span>
          <DateField
            value={task.due_date}
            disabled={!editable}
            onCommit={(dueDate) => actions.update(task.id, { dueDate })}
            className={fieldClass}
          />
        </label>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium">{strings.assignees}</legend>
        {assignable.length === 0 && <p className="text-xs text-muted-foreground">{strings.noPeople}</p>}
        <div className="flex flex-wrap gap-1.5">
          {assignable.map((person) => (
            <ToggleChip
              key={person.userId}
              pressed={assigned.has(person.userId)}
              disabled={!editable}
              onClick={() => actions.setAssignee(task, person.userId, !assigned.has(person.userId))}
            >
              <span className="flex size-4 items-center justify-center rounded-full bg-secondary text-[8px] font-medium text-secondary-foreground">
                {initials(person.name)}
              </span>
              <span className="truncate">{person.name}</span>
            </ToggleChip>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium">{strings.labels}</legend>
        {labels.length === 0 && <p className="text-xs text-muted-foreground">{strings.noLabels}</p>}
        <div className="flex flex-wrap gap-1.5">
          {labels.map((label) => (
            <ToggleChip
              key={label.id}
              pressed={attached.has(label.id)}
              disabled={!editable}
              onClick={() => actions.setLabel(task, label.id, !attached.has(label.id))}
            >
              <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: label.color ?? undefined }} />
              <span className="truncate">{label.name}</span>
            </ToggleChip>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1">
        <span className="text-xs font-medium">{strings.description}</span>
        <DescriptionEditor
          value={task.description_md}
          editable={editable}
          label={strings.description}
          onSave={(value) => {
            if (value !== task.description_md) actions.update(task.id, { descriptionMd: value });
          }}
          onUploadImage={editable ? historyActions.uploadImage : undefined}
          mentionPeople={mentionPeople}
        />
      </div>

      {!task.parent_id && (
        <section className="space-y-1.5">
          <h3 className="flex items-center gap-2 text-xs font-medium">
            {strings.subtasks}
            {subtasks.length > 0 && (
              <span className="font-normal text-muted-foreground">{strings.progress(doneCount, subtasks.length)}</span>
            )}
          </h3>
          {subtasks.length > 0 && (
            <div
              role="progressbar"
              aria-label={strings.progressBar(doneCount, subtasks.length)}
              aria-valuemin={0}
              aria-valuemax={subtasks.length}
              aria-valuenow={doneCount}
              className="h-1.5 overflow-hidden rounded-full bg-muted"
            >
              <div className="h-full bg-emerald-500 transition-[width]" style={{ width: `${(doneCount / subtasks.length) * 100}%` }} />
            </div>
          )}
          {subtasks.length > 0 && (
            <ul className="divide-y rounded-md border text-sm">
              {subtasks.map((subtask) => (
                <li key={subtask.id} className="flex items-center gap-2 px-2 py-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(subtask.completed_at)}
                    disabled={!editable || !doneState || !defaultState}
                    aria-label={subtask.completed_at ? strings.markOpen(subtask.title) : strings.markDone(subtask.title)}
                    onChange={(event) => {
                      const target = event.target.checked ? doneState : defaultState;
                      if (target) actions.move(subtask.id, target.id, null, null);
                    }}
                    className="size-4 shrink-0 accent-emerald-600"
                  />
                  <TaskRef task={subtask} />
                  <a
                    href={taskHref(subtask.sequence_id)}
                    onClick={(event) => {
                      event.preventDefault();
                      openTask(subtask.sequence_id);
                    }}
                    className={cn("min-w-0 flex-1 truncate hover:underline", subtask.completed_at && "text-muted-foreground line-through")}
                  >
                    {subtask.title}
                  </a>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {states.find((state) => state.id === subtask.state_id)?.name}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {editable && defaultState && (
            <QuickCreate stateId={defaultState.id} parentId={task.id} placeholder={strings.subtaskPlaceholder} />
          )}
        </section>
      )}

      <TaskTimeline seq={task.sequence_id} taskId={task.id} editable={editable} />

      {editable && (
        <button
          onClick={() => {
            actions.archive(task.id);
            onClose();
            notify({ text: t.tasks.archived, undo: () => actions.unarchive(task.id) });
          }}
          className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted"
        >
          <Archive className="size-4" aria-hidden />
          {strings.archive}
        </button>
      )}
    </div>
  );
}
