"use client";

import { DateField } from "@/components/forms/date-field";
import { CalendarDays, Columns3, Link2, List, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "@/lib/strings-pt";
import {
  DUE_FILTERS,
  GROUP_BY,
  hasActiveFilters,
  emptyFilters,
  NONE,
  ORDER_BY,
  PRIORITIES,
  STATE_GROUPS,
  type TaskFilters,
  type TaskQuery,
} from "@/lib/tasks/filters";
import type { ProjectLabel, ProjectPerson, ProjectState } from "@/lib/tasks/queries";
import { cn } from "@/lib/utils";
import { FilterMenu, MenuHeading, MenuOption, menuButtonClass } from "./filter-menu";
import { SavedViews } from "./saved-views";

const SEARCH_DEBOUNCE_MS = 300;
const strings = t.filters;

const toggled = <T extends string>(values: T[], value: T) =>
  values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

/** So grava na URL depois da pausa de digitacao. O que chega da URL substitui o rascunho. */
function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (value !== lastValue) {
    setLastValue(value);
    if (value !== draft.trim()) setDraft(value);
  }

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return (
    <label className="flex h-7 min-w-44 flex-1 items-center gap-1.5 rounded-md border px-2 sm:max-w-72">
      <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <input
        type="search"
        value={draft}
        maxLength={200}
        placeholder={strings.search}
        aria-label={strings.search}
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => onChange(next.trim()), SEARCH_DEBOUNCE_MS);
        }}
        className="w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
      />
    </label>
  );
}

export function FilterBar({
  projectId,
  query,
  states,
  labels,
  people,
  currentUserId,
  shown,
  total,
  onChange,
  notify,
}: {
  projectId: string;
  query: TaskQuery;
  states: ProjectState[];
  labels: ProjectLabel[];
  people: ProjectPerson[];
  currentUserId: string;
  shown: number;
  total: number;
  onChange: (change: (current: TaskQuery) => TaskQuery) => void;
  notify: (notice: { text: string }) => void;
}) {
  const { filters, display } = query;

  function setFilter(patch: (current: TaskFilters) => Partial<TaskFilters>) {
    onChange((current) => ({ ...current, filters: { ...current.filters, ...patch(current.filters) } }));
  }

  const assignable = people
    .filter((person) => person.hasAccess && person.userId !== currentUserId);
  const dueCount = filters.due.length + (filters.dueFrom || filters.dueTo ? 1 : 0);
  const active = hasActiveFilters(filters);
  const [showMore, setShowMore] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-1.5">
      <div role="group" aria-label={t.tasks.views.label} className="flex rounded-md border p-0.5">
        {(
          [
            { id: "board", label: t.tasks.views.board, icon: Columns3 },
            { id: "list", label: t.tasks.views.list, icon: List },
            { id: "calendar", label: t.tasks.views.calendar, icon: CalendarDays },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => onChange((current) => ({ ...current, display: { ...current.display, layout: id } }))}
            aria-pressed={display.layout === id}
            className={cn(
              "flex items-center gap-1.5 rounded px-2 py-0.5 text-xs",
              display.layout === id ? "bg-accent font-medium" : "text-muted-foreground hover:bg-muted",
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      <SavedViews projectId={projectId} currentUserId={currentUserId} query={query} onApply={(next) => onChange(() => next)} notify={notify} />

      <SearchBox value={filters.q} onChange={(q) => setFilter(() => ({ q }))} />

      {/* No celular, filtros, agrupamento e ordem ficam atras deste botao. */}
      <button
        onClick={() => setShowMore((value) => !value)}
        aria-expanded={showMore}
        className={cn(menuButtonClass, "md:hidden", active && "border-primary font-medium")}
      >
        <SlidersHorizontal className="size-3.5" aria-hidden />
        {showMore ? strings.lessOptions : strings.moreOptions}
      </button>

      <div className={cn("contents", !showMore && "max-md:hidden")}>
      <FilterMenu label={strings.assignee} count={filters.assignees.length}>
        <MenuOption
          selected={filters.assignees.includes(currentUserId)}
          onToggle={() => setFilter((current) => ({ assignees: toggled(current.assignees, currentUserId) }))}
        >
          {strings.me}
        </MenuOption>
        <MenuOption
          selected={filters.assignees.includes(NONE)}
          onToggle={() => setFilter((current) => ({ assignees: toggled(current.assignees, NONE) }))}
        >
          {strings.noAssignee}
        </MenuOption>
        {assignable.map((person) => (
          <MenuOption
            key={person.userId}
            selected={filters.assignees.includes(person.userId)}
            onToggle={() => setFilter((current) => ({ assignees: toggled(current.assignees, person.userId) }))}
          >
            {person.name}
          </MenuOption>
        ))}
      </FilterMenu>

      <FilterMenu label={strings.state} count={filters.states.length + filters.stateGroups.length}>
        <MenuHeading>{strings.states}</MenuHeading>
        {states.map((state) => (
          <MenuOption
            key={state.id}
            color={state.color}
            selected={filters.states.includes(state.id)}
            onToggle={() => setFilter((current) => ({ states: toggled(current.states, state.id) }))}
          >
            {state.name}
          </MenuOption>
        ))}
        <MenuHeading>{strings.stateGroups}</MenuHeading>
        {STATE_GROUPS.map((group) => (
          <MenuOption
            key={group}
            selected={filters.stateGroups.includes(group)}
            onToggle={() => setFilter((current) => ({ stateGroups: toggled(current.stateGroups, group) }))}
          >
            {t.projectSettings.groups[group]}
          </MenuOption>
        ))}
      </FilterMenu>

      <FilterMenu label={strings.priority} count={filters.priorities.length}>
        {PRIORITIES.map((priority) => (
          <MenuOption
            key={priority}
            selected={filters.priorities.includes(priority)}
            onToggle={() => setFilter((current) => ({ priorities: toggled(current.priorities, priority) }))}
          >
            {t.tasks.priorities[priority]}
          </MenuOption>
        ))}
      </FilterMenu>

      <FilterMenu label={strings.labels} count={filters.labels.length}>
        <MenuOption
          selected={filters.labels.includes(NONE)}
          onToggle={() => setFilter((current) => ({ labels: toggled(current.labels, NONE) }))}
        >
          {strings.noLabel}
        </MenuOption>
        {labels.map((label) => (
          <MenuOption
            key={label.id}
            color={label.color}
            selected={filters.labels.includes(label.id)}
            onToggle={() => setFilter((current) => ({ labels: toggled(current.labels, label.id) }))}
          >
            {label.name}
          </MenuOption>
        ))}
      </FilterMenu>

      <FilterMenu label={strings.due} count={dueCount}>
        {DUE_FILTERS.map((option) => (
          <MenuOption
            key={option}
            selected={filters.due.includes(option)}
            onToggle={() => setFilter((current) => ({ due: toggled(current.due, option) }))}
          >
            {strings.dueOptions[option]}
          </MenuOption>
        ))}
        <div className="grid grid-cols-2 gap-2 p-2 text-xs">
          <label className="space-y-1">
            <span className="text-muted-foreground">{strings.dueFrom}</span>
            <DateField
              value={filters.dueFrom}
              onCommit={(value) => setFilter(() => ({ dueFrom: value }))}
              className="w-full rounded border border-input bg-background p-1"
            />
          </label>
          <label className="space-y-1">
            <span className="text-muted-foreground">{strings.dueTo}</span>
            <DateField
              value={filters.dueTo}
              onCommit={(value) => setFilter(() => ({ dueTo: value }))}
              className="w-full rounded border border-input bg-background p-1"
            />
          </label>
        </div>
      </FilterMenu>

      <span aria-hidden className="mx-0.5 hidden h-4 w-px bg-border sm:block" />

      <FilterMenu label={`${strings.groupBy}: ${strings.groups[display.groupBy]}`}>
        {GROUP_BY.map((groupBy) => (
          <MenuOption
            key={groupBy}
            role="menuitemradio"
            selected={display.groupBy === groupBy}
            onToggle={() => onChange((current) => ({ ...current, display: { ...current.display, groupBy } }))}
          >
            {strings.groups[groupBy]}
          </MenuOption>
        ))}
      </FilterMenu>

      <FilterMenu label={`${strings.orderBy}: ${strings.orders[display.orderBy]}`}>
        {ORDER_BY.map((orderBy) => (
          <MenuOption
            key={orderBy}
            role="menuitemradio"
            selected={display.orderBy === orderBy}
            onToggle={() => onChange((current) => ({ ...current, display: { ...current.display, orderBy } }))}
          >
            {strings.orders[orderBy]}
          </MenuOption>
        ))}
      </FilterMenu>

      <button
        className={cn(menuButtonClass, "text-muted-foreground")}
        onClick={() => {
          void navigator.clipboard.writeText(window.location.href).then(() => notify({ text: strings.linkCopied }));
        }}
      >
        <Link2 className="size-3.5" aria-hidden />
        {strings.copyLink}
      </button>
      </div>

      {active && (
        <>
          <button
            className={cn(menuButtonClass, "text-muted-foreground")}
            onClick={() => onChange((current) => ({ ...current, filters: emptyFilters }))}
          >
            <X className="size-3.5" aria-hidden />
            {strings.clear}
          </button>
          <span role="status" className="text-xs text-muted-foreground tabular-nums">
            {strings.count(shown, total)}
          </span>
        </>
      )}
    </div>
  );
}
