"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { addDays, formatDueDate, todayIso } from "@/lib/dates";
import { t } from "@/lib/strings-pt";
import type { TaskListItem } from "@/lib/tasks/queries";
import { cn } from "@/lib/utils";
import { useProject } from "./project-context";
import { PriorityIcon } from "./task-badges";
import { isTempId } from "./use-project-data";

const strings = t.tasks.calendar;
const MAX_PER_DAY = 4;
const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const DRAG_TYPE = "application/x-kanban-task";

/** "Dezembro de 2026": so a primeira letra maiuscula. */
function monthTitle(start: string) {
  const text = monthFormat.format(new Date(`${start}T00:00:00Z`));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Primeiro dia do mes de `date` (AAAA-MM-DD). */
function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}

function shiftMonth(start: string, months: number) {
  const value = new Date(`${start}T00:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + months, 1);
  return value.toISOString().slice(0, 10);
}

/** Semanas de segunda a domingo que cobrem o mes. */
export function monthGrid(start: string): string[][] {
  const weekday = (new Date(`${start}T00:00:00Z`).getUTCDay() + 6) % 7;
  let day = addDays(start, -weekday);
  const month = start.slice(0, 7);
  const weeks: string[][] = [];
  do {
    const week = Array.from({ length: 7 }, (_, index) => addDays(day, index));
    weeks.push(week);
    day = addDays(day, 7);
  } while (day.slice(0, 7) === month);
  return weeks;
}

/**
 * Calendario de prazos do projeto, com os mesmos filtros do board. Arrastar uma
 * task para outro dia muda o prazo pela mesma acao do painel.
 */
export function TaskCalendar({ tasks }: { tasks: TaskListItem[] }) {
  const { project, canWrite, actions, openTask, taskHref, notify } = useProject();
  const today = todayIso();
  const [start, setStart] = useState(() => monthStart(today));
  const [dropDay, setDropDay] = useState<string | null>(null);
  const weeks = useMemo(() => monthGrid(start), [start]);
  const month = start.slice(0, 7);

  const byDay = useMemo(() => {
    const map = new Map<string, TaskListItem[]>();
    for (const task of tasks) {
      if (!task.due_date) continue;
      const list = map.get(task.due_date) ?? [];
      list.push(task);
      map.set(task.due_date, list);
    }
    return map;
  }, [tasks]);
  const withoutDue = tasks.filter((task) => !task.due_date).length;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  function moveTo(taskId: string, day: string) {
    const task = tasks.find((item) => item.id === taskId);
    if (!task || task.due_date === day || isTempId(task.id)) return;
    actions.update(task.id, { dueDate: day });
    notify({ text: strings.moved(`${project.identifier}-${task.sequence_id}`, formatDueDate(day)) });
  }

  return (
    <section aria-label={strings.label} className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-3">
      <header className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setStart((value) => shiftMonth(value, -1))}
          aria-label={strings.previous}
          title={strings.previous}
          className="flex size-8 items-center justify-center rounded-md border hover:bg-muted"
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => setStart((value) => shiftMonth(value, 1))}
          aria-label={strings.next}
          title={strings.next}
          className="flex size-8 items-center justify-center rounded-md border hover:bg-muted"
        >
          <ChevronRight className="size-4" aria-hidden />
        </button>
        <h2 className="text-base font-semibold" aria-live="polite">
          {monthTitle(start)}
        </h2>
        <button
          type="button"
          onClick={() => setStart(monthStart(today))}
          disabled={month === today.slice(0, 7)}
          className="rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted disabled:opacity-40"
        >
          {strings.today}
        </button>
        <p className="ml-auto text-xs text-muted-foreground">
          {withoutDue > 0 && strings.noDue(withoutDue)} {canWrite && <span className="hidden md:inline">{strings.dropHint}</span>}
        </p>
      </header>

      <div className="min-w-[44rem] flex-1">
        <div className="grid grid-cols-7 gap-px pb-1 text-center text-xs font-medium text-muted-foreground" aria-hidden>
          {strings.weekdays.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div role="grid" aria-label={strings.label} className="grid auto-rows-[minmax(7rem,1fr)] grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border">
          {weeks.flat().map((day) => {
            const items = byDay.get(day) ?? [];
            const inMonth = day.slice(0, 7) === month;
            const isToday = day === today;
            const open = expanded.has(day);
            const shown = open ? items : items.slice(0, MAX_PER_DAY);
            return (
              <div
                key={day}
                role="gridcell"
                aria-label={strings.day(formatDueDate(day), items.length)}
                onDragOver={(event) => {
                  if (!canWrite || !event.dataTransfer.types.includes(DRAG_TYPE)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (dropDay !== day) setDropDay(day);
                }}
                onDragLeave={() => setDropDay((value) => (value === day ? null : value))}
                onDrop={(event) => {
                  event.preventDefault();
                  setDropDay(null);
                  const id = event.dataTransfer.getData(DRAG_TYPE);
                  if (id) moveTo(id, day);
                }}
                className={cn(
                  "flex min-w-0 flex-col gap-1 bg-card p-1.5 transition-colors",
                  !inMonth && "bg-muted/40 text-muted-foreground",
                  dropDay === day && "bg-primary/10 ring-2 ring-primary/40 ring-inset",
                )}
              >
                <span
                  className={cn(
                    "flex size-6 items-center justify-center self-end rounded-full text-xs tabular-nums",
                    isToday && "bg-primary font-semibold text-primary-foreground",
                  )}
                >
                  {Number(day.slice(8))}
                </span>
                {shown.map((task) => {
                  const done = Boolean(task.completed_at);
                  const late = !done && day < today;
                  return (
                    <a
                      key={task.id}
                      href={taskHref(task.sequence_id)}
                      draggable={canWrite && !isTempId(task.id)}
                      onDragStart={(event) => {
                        event.dataTransfer.setData(DRAG_TYPE, task.id);
                        event.dataTransfer.effectAllowed = "move";
                      }}
                      onClick={(event) => {
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                        event.preventDefault();
                        openTask(task.sequence_id);
                      }}
                      title={`${project.identifier}-${task.sequence_id} · ${task.title}`}
                      className={cn(
                        "flex min-w-0 items-center gap-1 rounded border bg-background px-1.5 py-0.5 text-xs hover:border-foreground/30 hover:shadow-sm",
                        done && "text-muted-foreground line-through opacity-70",
                        late && "border-destructive/40 bg-destructive/5",
                        canWrite && "cursor-grab active:cursor-grabbing",
                      )}
                    >
                      <PriorityIcon priority={task.priority} />
                      <span className="truncate">{task.title}</span>
                    </a>
                  );
                })}
                {items.length > MAX_PER_DAY && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpanded((current) => {
                        const next = new Set(current);
                        if (next.has(day)) next.delete(day);
                        else next.add(day);
                        return next;
                      })
                    }
                    className="self-start rounded px-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {open ? strings.less : strings.more(items.length - MAX_PER_DAY)}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
