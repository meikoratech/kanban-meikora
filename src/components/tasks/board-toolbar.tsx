"use client";

import { AlarmClock, ChevronsUp, PartyPopper, User } from "lucide-react";
import { useEffect, useState } from "react";
import { t } from "@/lib/strings-pt";
import type { TaskFilters, TaskQuery } from "@/lib/tasks/filters";
import type { ProjectState, TaskListItem } from "@/lib/tasks/queries";
import { celebrationEnabled, setCelebrationEnabled } from "@/lib/ui/celebrate";
import { cn } from "@/lib/utils";

const strings = t.tasks.board;

type Quick = {
  id: keyof typeof strings.quick;
  icon: typeof User;
  active: (filters: TaskFilters) => boolean;
  toggle: (filters: TaskFilters) => TaskFilters;
};

/**
 * Faixa entre os filtros e o board: progresso do projeto (canceladas fora da conta),
 * filtros de um clique e a chave da celebração. Os filtros só mexem na URL, como os outros.
 */
export function BoardToolbar({
  tasks,
  states,
  currentUserId,
  query,
  onChange,
}: {
  tasks: TaskListItem[];
  states: ProjectState[];
  currentUserId: string;
  query: TaskQuery;
  onChange: (change: (current: TaskQuery) => TaskQuery) => void;
}) {
  const [celebrating, setCelebrating] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- preferencia do navegador, lida depois de montar
    setCelebrating(celebrationEnabled());
  }, []);

  const groupOf = new Map(states.map((state) => [state.id, state.group]));
  const counted = tasks.filter((task) => groupOf.get(task.state_id) !== "cancelled");
  const done = counted.filter((task) => groupOf.get(task.state_id) === "completed").length;
  const started = counted.filter((task) => groupOf.get(task.state_id) === "started").length;
  const total = counted.length;
  const percent = total ? Math.round((done / total) * 100) : 0;

  const quick: Quick[] = [
    {
      id: "mine",
      icon: User,
      active: (filters) => filters.assignees.length === 1 && filters.assignees[0] === currentUserId,
      toggle: (filters) => ({
        ...filters,
        assignees: filters.assignees.length === 1 && filters.assignees[0] === currentUserId ? [] : [currentUserId],
      }),
    },
    {
      id: "overdue",
      icon: AlarmClock,
      active: (filters) => filters.due.length === 1 && filters.due[0] === "overdue",
      toggle: (filters) => ({
        ...filters,
        due: filters.due.length === 1 && filters.due[0] === "overdue" ? [] : ["overdue"],
      }),
    },
    {
      id: "urgent",
      icon: ChevronsUp,
      active: (filters) => filters.priorities.length === 1 && filters.priorities[0] === "urgent",
      toggle: (filters) => ({
        ...filters,
        priorities: filters.priorities.length === 1 && filters.priorities[0] === "urgent" ? [] : ["urgent"],
      }),
    },
  ];

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-3 py-2">
      {total > 0 && (
        <div className="flex min-w-56 items-center gap-2 text-xs" title={strings.progressLabel}>
          <div
            role="progressbar"
            aria-label={strings.progressLabel}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-valuetext={strings.progress(done, total)}
            className="relative h-1.5 w-32 overflow-hidden rounded-full bg-muted"
          >
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-amber-500/70 transition-[width] duration-500"
              style={{ width: `${((done + started) / total) * 100}%` }}
            />
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-emerald-500 transition-[width] duration-500"
              style={{ width: `${(done / total) * 100}%` }}
            />
          </div>
          <span className="font-medium tabular-nums">{percent}%</span>
          <span className="text-muted-foreground">{strings.progress(done, total)}</span>
        </div>
      )}

      <div role="group" aria-label={strings.quickFilters} className="flex flex-wrap items-center gap-1.5">
        {quick.map(({ id, icon: Icon, active, toggle }) => {
          const on = active(query.filters);
          return (
            <button
              key={id}
              aria-pressed={on}
              onClick={() => onChange((current) => ({ ...current, filters: toggle(current.filters) }))}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors",
                on ? "border-primary/50 bg-brand-soft font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {strings.quick[id]}
            </button>
          );
        })}
      </div>

      <button
        aria-pressed={celebrating}
        onClick={() => {
          setCelebrationEnabled(!celebrating);
          setCelebrating(!celebrating);
        }}
        title={strings.celebrate}
        className={cn(
          "ml-auto inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs transition-colors hover:bg-muted",
          celebrating ? "text-foreground" : "text-muted-foreground line-through decoration-1",
        )}
      >
        <PartyPopper className={cn("size-3.5", celebrating && "text-primary")} aria-hidden />
        {strings.celebrate}
      </button>
    </div>
  );
}

/** Forma do board em cinza enquanto os dados chegam. */
export function BoardSkeleton() {
  const columns = [3, 2, 4, 1];
  return (
    <div aria-busy="true" aria-label={t.common.loading} className="flex min-h-0 flex-1 gap-3 overflow-hidden p-3">
      {columns.map((cards, index) => (
        <div key={index} className="flex w-72 shrink-0 flex-col gap-1.5 rounded-lg bg-muted/50 p-1.5">
          <div className="skeleton m-1 h-4 w-24 rounded" />
          {Array.from({ length: cards }, (_, card) => (
            <div key={card} className="space-y-2 rounded-lg border bg-card p-3">
              <div className="skeleton h-3 w-12 rounded" />
              <div className="skeleton h-3.5 w-full rounded" />
              <div className="skeleton h-3.5 w-2/3 rounded" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
