"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarClock, CircleAlert, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { timeAgo, todayIso } from "@/lib/dates";
import { createClient } from "@/lib/supabase/browser";
import { t } from "@/lib/strings-pt";
import { listOverviewTasks } from "@/lib/tasks/queries";
import { buildProjectStats, sumStats, type ProjectStats } from "@/lib/tasks/overview";
import { cn } from "@/lib/utils";
import { ProjectMark } from "@/components/app/project-mark";
import { initials } from "./task-card";
import { useTeamMeta, useWorkspaceRealtime, workspaceKeys } from "./use-workspace-data";

const strings = t.projects.overview;
const GROUP_ORDER = ["completed", "started", "unstarted", "backlog"] as const;
const groupColors: Record<(typeof GROUP_ORDER)[number], string> = {
  completed: "bg-emerald-500",
  started: "bg-amber-500",
  unstarted: "bg-blue-500",
  backlog: "bg-muted-foreground/40",
};
const MAX_PEOPLE = 5;

export type OverviewProject = {
  id: string;
  name: string;
  identifier: string;
  description: string | null;
  color: string | null;
  logo_path: string | null;
};

export function useOverviewTasks(workspaceId: string) {
  const db = createClient();
  return useQuery({
    queryKey: [...workspaceKeys.team(workspaceId), "overview"],
    queryFn: () => listOverviewTasks(db, workspaceId),
    staleTime: 0,
  });
}

/** Barra empilhada: concluídas, em andamento, a fazer, backlog. */
function ProgressBar({ stats }: { stats: ProjectStats }) {
  return (
    <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
      {GROUP_ORDER.map((group) =>
        stats.byGroup[group] > 0 ? (
          <span key={group} className={groupColors[group]} style={{ width: `${(stats.byGroup[group] / stats.total) * 100}%` }} />
        ) : null,
      )}
    </div>
  );
}

function ProjectCard({
  project,
  stats,
  names,
  loading,
}: {
  project: OverviewProject;
  stats: ProjectStats | undefined;
  names: Map<string, string>;
  loading: boolean;
}) {
  const total = stats?.total ?? 0;
  const done = stats?.byGroup.completed ?? 0;
  const percent = total ? Math.round((done / total) * 100) : 0;
  const people = (stats?.people ?? []).map((id) => names.get(id) ?? "?").sort((a, b) => a.localeCompare(b, "pt-BR"));

  return (
    <Link
      href={`/p/${project.identifier}/tasks`}
      prefetch={false}
      className="flex h-full flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground transition-colors hover:border-foreground/20 hover:bg-muted/40"
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <ProjectMark color={project.color} logoPath={project.logo_path} size="lg" />
          <span className="truncate font-medium">{project.name}</span>
          <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">{project.identifier}</span>
        </div>
        {project.description && <p className="line-clamp-2 text-sm text-muted-foreground">{project.description}</p>}
      </div>

      {loading ? (
        <div className="h-14 animate-pulse rounded-md bg-muted" aria-label={t.common.loading} />
      ) : stats === undefined || total === 0 ? (
        <p className="text-sm text-muted-foreground">{strings.noTasks}</p>
      ) : (
        <>
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium">{strings.progress(done, total)}</span>
              <span className="tabular-nums text-muted-foreground">{percent}%</span>
            </div>
            <ProgressBar stats={stats} />
            <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              {GROUP_ORDER.map((group) => (
                <li key={group} className="flex items-center gap-1">
                  <span aria-hidden className={cn("size-2 rounded-full", groupColors[group])} />
                  {strings.groups[group]} <span className="tabular-nums text-foreground">{stats.byGroup[group]}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {stats.overdue > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-destructive/40 px-2 py-0.5 font-medium text-destructive">
                <CircleAlert className="size-3.5" aria-hidden />
                {strings.overdue(stats.overdue)}
              </span>
            )}
            {stats.dueSoon > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                <CalendarClock className="size-3.5" aria-hidden />
                {strings.dueSoon(stats.dueSoon)}
              </span>
            )}
            {stats.overdue === 0 && stats.dueSoon === 0 && (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <CircleCheck className="size-3.5 text-emerald-500" aria-hidden />
                {strings.onTrack}
              </span>
            )}
          </div>
        </>
      )}

      <div className="mt-auto flex items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
        {people.length > 0 ? (
          <span className="flex -space-x-1" title={`${strings.people}: ${people.join(", ")}`}>
            {people.slice(0, MAX_PEOPLE).map((name, index) => (
              <span
                key={`${name}-${index}`}
                className="flex size-6 items-center justify-center rounded-full border border-card bg-secondary text-[10px] font-medium text-secondary-foreground"
              >
                {initials(name)}
              </span>
            ))}
            {people.length > MAX_PEOPLE && (
              <span className="flex size-6 items-center justify-center rounded-full border border-card bg-muted text-[10px]">
                +{people.length - MAX_PEOPLE}
              </span>
            )}
          </span>
        ) : (
          <span>{strings.nobody}</span>
        )}
        {stats?.lastUpdate && <span className="ml-auto truncate">{strings.updated(timeAgo(stats.lastUpdate))}</span>}
      </div>
    </Link>
  );
}

export function ProjectsOverview({ workspaceId, projects }: { workspaceId: string; projects: OverviewProject[] }) {
  const tasks = useOverviewTasks(workspaceId);
  const { people } = useTeamMeta(workspaceId);
  useWorkspaceRealtime();
  const [today] = useState(() => todayIso());

  const stats = useMemo(() => buildProjectStats(tasks.data ?? [], today), [tasks.data, today]);
  const names = useMemo(() => new Map((people.data ?? []).map((person) => [person.userId, person.name])), [people.data]);
  const totals = useMemo(
    () => sumStats(projects.map((project) => stats.get(project.id)).filter((item) => item !== undefined)),
    [projects, stats],
  );

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {tasks.data && (
          <ul className="flex flex-wrap gap-2 text-xs">
            <li className="rounded-full border px-2.5 py-1 font-medium tabular-nums">{strings.totals.projects(projects.length)}</li>
            <li className="rounded-full border px-2.5 py-1 font-medium tabular-nums">{strings.totals.open(totals.open)}</li>
            <li className="rounded-full border border-amber-500/40 px-2.5 py-1 font-medium tabular-nums text-amber-700 dark:text-amber-300">
              {strings.totals.started(totals.started)}
            </li>
            {totals.overdue > 0 && (
              <li className="rounded-full border border-destructive/40 px-2.5 py-1 font-medium tabular-nums text-destructive">
                {strings.totals.overdue(totals.overdue)}
              </li>
            )}
          </ul>
        )}
        {tasks.isError && (
          <p role="alert" className="text-sm">
            {strings.loadError}{" "}
            <button onClick={() => tasks.refetch()} className="underline">{t.common.retry}</button>
          </p>
        )}
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {projects.map((project) => (
          <li key={project.id}>
            <ProjectCard project={project} stats={stats.get(project.id)} names={names} loading={tasks.isPending} />
          </li>
        ))}
      </ul>
    </div>
  );
}
