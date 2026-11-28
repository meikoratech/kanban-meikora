"use client";

import { Columns3, List, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { todayIso } from "@/lib/dates";
import { t } from "@/lib/strings-pt";
import { NONE } from "@/lib/tasks/filters";
import { CROSS_PROJECT_LIMIT, type CrossProjectTask } from "@/lib/tasks/queries";
import {
  buildTeamColumns,
  buildTeamRows,
  DONE_COLUMN,
  parseTeamQuery,
  serializeTeamQuery,
  type TeamQuery,
  type TeamRow,
} from "@/lib/tasks/team";
import { cn } from "@/lib/utils";
import { CrossProjectRow } from "./cross-project-row";
import { FilterMenu, MenuOption } from "./filter-menu";
import { useTeamMeta, useTeamTasks, useWorkspaceRealtime } from "./use-workspace-data";

const strings = t.team;
const CELL_LIMIT = 5;

const toggled = (values: string[], value: string) =>
  values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

function Counters({ row }: { row: TeamRow<CrossProjectTask> }) {
  return (
    <p className="flex flex-wrap gap-x-2 text-xs font-normal text-muted-foreground">
      <span>{strings.open(row.open)}</span>
      <span className={cn(row.overdue > 0 && "font-medium text-destructive")}>{strings.overdue(row.overdue)}</span>
      <span>{strings.dueSoon(row.dueSoon)}</span>
    </p>
  );
}

function Cell({ tasks, today }: { tasks: CrossProjectTask[]; today: string }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? tasks : tasks.slice(0, CELL_LIMIT);
  return (
    <td className="w-56 min-w-56 border-l p-1.5 align-top">
      <span className="block px-1.5 pb-1 text-xs text-muted-foreground tabular-nums">{tasks.length}</span>
      {visible.map((task) => (
        <CrossProjectRow key={task.id} task={task} today={today} compact />
      ))}
      {tasks.length > visible.length && (
        <button
          onClick={() => setExpanded(true)}
          className="w-full rounded py-1 text-xs text-muted-foreground hover:bg-muted"
        >
          {strings.showMore(tasks.length - visible.length)}
        </button>
      )}
    </td>
  );
}

export function TeamView({ workspaceId }: { workspaceId: string }) {
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const query = useMemo(() => parseTeamQuery(new URLSearchParams(search)), [search]);

  const tasks = useTeamTasks(workspaceId);
  const { projects, states, people } = useTeamMeta(workspaceId);
  useWorkspaceRealtime();
  const [today] = useState(() => todayIso());

  const change = useCallback((patch: (current: TeamQuery) => TeamQuery) => {
    const current = parseTeamQuery(new URLSearchParams(window.location.search));
    const next = serializeTeamQuery(patch(current));
    window.history.replaceState(null, "", `${window.location.pathname}${next ? `?${next}` : ""}`);
  }, []);

  // Identificador na URL: o link fica legivel. Valor desconhecido nao esconde tudo.
  const visibleProjects = useMemo(() => {
    const all = projects.data ?? [];
    const chosen = all.filter((project) => query.projects.includes(project.identifier));
    return chosen.length > 0 ? chosen : all;
  }, [projects.data, query.projects]);
  const singleProject = query.projects.length === 1 && visibleProjects.length === 1 ? visibleProjects[0] : null;
  const projectIds = useMemo(() => new Set(visibleProjects.map((project) => project.id)), [visibleProjects]);

  const columns = useMemo(() => buildTeamColumns(states.data ?? [], projectIds), [projectIds, states.data]);
  const { rows, totalOpen } = useMemo(
    () =>
      buildTeamRows(
        (tasks.data ?? []).filter((task) => projectIds.has(task.project_id)),
        { people: people.data ?? [], noneLabel: strings.noAssignee, selected: query.people, today },
      ),
    [people.data, projectIds, query.people, tasks.data, today],
  );

  const failed = tasks.isError || projects.isError || states.isError || people.isError;
  const loading = tasks.isPending || projects.isPending || states.isPending || people.isPending;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-1.5">
        <h1 className="mr-2 text-sm font-semibold">{strings.title}</h1>
        <div role="group" aria-label={t.tasks.views.label} className="flex rounded-md border p-0.5">
          {(
            [
              { id: "matrix", label: strings.matrix, icon: Columns3 },
              { id: "list", label: strings.list, icon: List },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => change((current) => ({ ...current, view: id }))}
              aria-pressed={query.view === id}
              className={cn(
                "flex items-center gap-1.5 rounded px-2 py-0.5 text-xs",
                query.view === id ? "bg-accent font-medium" : "text-muted-foreground hover:bg-muted",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {label}
            </button>
          ))}
        </div>
        <FilterMenu label={strings.project} count={query.projects.length}>
          {(projects.data ?? []).map((project) => (
            <MenuOption
              key={project.id}
              color={project.color}
              selected={query.projects.includes(project.identifier)}
              onToggle={() =>
                change((current) => ({ ...current, projects: toggled(current.projects, project.identifier) }))
              }
            >
              {project.name}
            </MenuOption>
          ))}
        </FilterMenu>
        <FilterMenu label={strings.person} count={query.people.length}>
          {[...(people.data ?? []).map((person) => ({ id: person.userId, name: person.name })), { id: NONE, name: strings.noAssignee }].map(
            (person) => (
              <MenuOption
                key={person.id}
                selected={query.people.includes(person.id)}
                onToggle={() => change((current) => ({ ...current, people: toggled(current.people, person.id) }))}
              >
                {person.name}
              </MenuOption>
            ),
          )}
        </FilterMenu>
        {!loading && !failed && (
          <span role="status" className="ml-auto text-xs text-muted-foreground tabular-nums">
            {strings.total(totalOpen)}
          </span>
        )}
      </div>

      {loading && !failed && <p className="p-4 text-sm text-muted-foreground">{t.common.loading}</p>}
      {failed && (
        <div className="space-y-2 p-4 text-sm">
          <p role="alert">{strings.loadError}</p>
          <button
            onClick={() => {
              void tasks.refetch();
              void projects.refetch();
              void states.refetch();
              void people.refetch();
            }}
            className="underline"
          >
            {t.common.retry}
          </button>
        </div>
      )}
      {tasks.data?.length === CROSS_PROJECT_LIMIT && (
        <p className="border-b px-3 py-1 text-xs text-muted-foreground">{strings.truncated}</p>
      )}
      {!loading && !failed && projects.data?.length === 0 && (
        <div className="p-4">
          <EmptyState icon={Users} title={strings.noProjects} hint={t.projects.emptyMember} />
        </div>
      )}

      {!loading && !failed && (projects.data?.length ?? 0) > 0 &&
        (query.view === "matrix" ? (
          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-max min-w-full border-collapse text-sm">
              <thead className="sticky top-0 z-[6] bg-background">
                <tr className="border-b text-left text-xs">
                  <th scope="col" className="sticky left-0 z-[7] w-36 min-w-36 md:w-52 md:min-w-52 bg-background p-2 font-medium">{strings.person}</th>
                  {columns.map((column) => (
                    <th key={column.key} scope="col" className="border-l p-2 font-medium">
                      <span className="flex items-center gap-1.5">
                        {column.color && <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: column.color }} />}
                        {column.name}
                      </span>
                    </th>
                  ))}
                  <th scope="col" className="border-l p-2 font-medium">{strings.done}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key} className="border-b">
                    <th scope="row" className="sticky left-0 z-[5] w-36 min-w-36 md:w-52 md:min-w-52 space-y-1 bg-background p-2 text-left align-top font-medium">
                      <PersonLink row={row} onOpen={() => change((current) => ({ ...current, people: [row.key], view: "list" }))} />
                      <Counters row={row} />
                      {singleProject && (
                        <Link
                          prefetch={false}
                          href={`/p/${singleProject.identifier}/tasks?assignee=${row.key}`}
                          className="block text-xs font-normal underline"
                        >
                          {strings.openInBoard}
                        </Link>
                      )}
                    </th>
                    {[...columns.map((column) => column.key), DONE_COLUMN].map((key) => (
                      <Cell key={key} tasks={row.cells[key] ?? []} today={today} />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mx-auto min-h-0 w-full max-w-3xl flex-1 space-y-5 overflow-y-auto p-4">
            {rows.map((row) => {
              const open = columns.flatMap((column) => row.cells[column.key] ?? []);
              const done = row.cells[DONE_COLUMN] ?? [];
              return (
                <section key={row.key} aria-label={row.name} className="space-y-1">
                  <h2 className="text-sm font-medium">
                    <PersonLink row={row} onOpen={() => change((current) => ({ ...current, people: [row.key] }))} />
                  </h2>
                  <Counters row={row} />
                  {open.length + done.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{strings.noTasks}</p>
                  ) : (
                    <ul className="divide-y rounded-lg border">
                      {[...open, ...done].map((task) => (
                        <li key={task.id}>
                          <CrossProjectRow task={task} today={today} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        ))}
    </div>
  );
}

function PersonLink({ row, onOpen }: { row: TeamRow<CrossProjectTask>; onOpen: () => void }) {
  return (
    <button onClick={onOpen} title={strings.openPerson(row.name)} className="text-left hover:underline">
      {row.name}
    </button>
  );
}
