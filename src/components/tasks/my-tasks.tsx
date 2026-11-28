"use client";

import {
  CalendarClock,
  CalendarDays,
  CalendarOff,
  CalendarRange,
  CircleAlert,
  ListTodo,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { dueBucket, todayIso } from "@/lib/dates";
import { t } from "@/lib/strings-pt";
import { compareBy } from "@/lib/tasks/filters";
import { CROSS_PROJECT_LIMIT, type CrossProjectTask } from "@/lib/tasks/queries";
import { cn } from "@/lib/utils";
import { CrossProjectRow } from "./cross-project-row";
import { useMyTasks, useWorkspaceRealtime } from "./use-workspace-data";

const GROUPS = ["overdue", "today", "week", "later", "none"] as const;
type Group = (typeof GROUPS)[number];

const groupStyle: Record<Group, { icon: LucideIcon; className: string }> = {
  overdue: { icon: CircleAlert, className: "text-destructive" },
  today: { icon: CalendarClock, className: "text-amber-600 dark:text-amber-400" },
  week: { icon: CalendarDays, className: "text-sky-600 dark:text-sky-400" },
  later: { icon: CalendarRange, className: "text-muted-foreground" },
  none: { icon: CalendarOff, className: "text-muted-foreground" },
};

const byDueThenPriority = (a: CrossProjectTask, b: CrossProjectTask) =>
  (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
  compareBy("priority")(
    { ...a, sort_order: 0, created_at: "", updated_at: "" },
    { ...b, sort_order: 0, created_at: "", updated_at: "" },
  );

function Summary({ groups, total }: { groups: Record<Group, CrossProjectTask[]>; total: number }) {
  const strings = t.myTasks.summary;
  const items: { text: string; className?: string; show: boolean }[] = [
    { text: strings.open(total), show: true },
    { text: strings.overdue(groups.overdue.length), className: "border-destructive/40 text-destructive", show: groups.overdue.length > 0 },
    { text: strings.today(groups.today.length), className: "border-amber-500/40 text-amber-700 dark:text-amber-300", show: groups.today.length > 0 },
    { text: strings.week(groups.week.length), show: groups.week.length > 0 },
  ];
  return (
    <ul className="flex flex-wrap gap-2 text-xs">
      {items
        .filter((item) => item.show)
        .map((item) => (
          <li key={item.text} className={cn("rounded-full border px-2.5 py-1 font-medium tabular-nums", item.className)}>
            {item.text}
          </li>
        ))}
    </ul>
  );
}

export function MyTasks({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const tasks = useMyTasks(workspaceId, userId);
  useWorkspaceRealtime();
  const [today] = useState(() => todayIso());

  const groups = useMemo(() => {
    const result = Object.fromEntries(GROUPS.map((group) => [group, [] as CrossProjectTask[]])) as Record<
      Group,
      CrossProjectTask[]
    >;
    for (const task of tasks.data ?? []) result[dueBucket(task.due_date, today, true) as Group]?.push(task);
    for (const group of GROUPS) result[group].sort(byDueThenPriority);
    return result;
  }, [tasks.data, today]);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 md:p-6">
      <header className="space-y-3">
        <PageHeader icon={ListTodo} title={t.myTasks.title} description={t.myTasks.subtitle} />
        {Boolean(tasks.data?.length) && <Summary groups={groups} total={tasks.data?.length ?? 0} />}
      </header>
      {tasks.isPending && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
      {tasks.isError && (
        <div className="space-y-2 text-sm">
          <p role="alert">{t.team.loadError}</p>
          <button onClick={() => tasks.refetch()} className="underline">{t.common.retry}</button>
        </div>
      )}
      {tasks.data?.length === 0 && (
        <EmptyState icon={ListTodo} title={t.myTasks.empty} hint={t.myTasks.emptyHint}>
          <Link href="/projects" prefetch={false} className="rounded-md border px-3 py-1.5 hover:bg-muted">
            {t.myTasks.emptyAction}
          </Link>
        </EmptyState>
      )}
      {tasks.data?.length === CROSS_PROJECT_LIMIT && <p className="text-xs text-muted-foreground">{t.team.truncated}</p>}
      {GROUPS.filter((group) => groups[group].length > 0).map((group) => {
        const { icon: Icon, className } = groupStyle[group];
        return (
          <section key={group} aria-label={t.myTasks.groups[group]} className="space-y-2">
            <h2 className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
              <span className="flex items-center gap-1.5 self-center">
                <Icon className={cn("size-4", className)} aria-hidden />
                {t.myTasks.groups[group]}
              </span>
              <span className="rounded-full bg-muted px-1.5 text-xs font-normal tabular-nums text-muted-foreground">
                {groups[group].length}
              </span>
              <span className="text-xs font-normal text-muted-foreground">{t.myTasks.groupHints[group]}</span>
            </h2>
            <ul className="divide-y overflow-hidden rounded-lg border bg-card">
              {groups[group].map((task) => (
                <li key={task.id}>
                  <CrossProjectRow task={task} today={today} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
