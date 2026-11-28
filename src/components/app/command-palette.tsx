"use client";

import { useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import { CheckSquare, FileText, FolderKanban, Plus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useDebounced, useTeamTasks } from "@/components/tasks/use-workspace-data";
import { t } from "@/lib/strings-pt";
import { createClient } from "@/lib/supabase/browser";
import { searchPages } from "@/lib/docs/queries";
import { searchWorkspaceTasks } from "@/lib/tasks/queries";
import { matchTitle, normalizeText, parseTaskRef } from "@/lib/tasks/search";
import type { SearchProject } from "./global-search";

const strings = t.search;
const MAX_TASKS = 15;
const itemClass =
  "flex min-h-9 cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm data-[selected=true]:bg-accent";
const headingClass =
  "[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground";

type Hit = { id: string; ref: string; title: string; identifier: string; sequence: number; rank: number };

export function CommandPalette({
  open,
  onOpenChange,
  workspaceId,
  projects,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  projects: SearchProject[];
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const q = useDebounced(text.trim());
  const needle = text.trim();
  const ref = parseTaskRef(needle);

  // Titulos das tasks abertas ja em memoria: comparar aqui tolera erro de digitacao,
  // o que o PostgREST nao faz sem funcao no schema public.
  const local = useTeamTasks(workspaceId, open);
  const db = createClient();
  const remote = useQuery({
    queryKey: ["search", workspaceId, q],
    queryFn: () => searchWorkspaceTasks(db, workspaceId, q, parseTaskRef(q)),
    enabled: open && q.length >= 2,
    placeholderData: (previous) => previous,
  });
  // Paginas: titulo e texto, so a partir de 2 letras e sem o formato WEB-12.
  const pages = useQuery({
    queryKey: ["search-pages", workspaceId, q],
    queryFn: () => searchPages(db, workspaceId, q),
    enabled: open && q.length >= 2 && !parseTaskRef(q),
    placeholderData: (previous) => previous,
  });
  const pageHits = needle.length >= 2 && !ref ? (pages.data ?? []) : [];

  const hits = useMemo<Hit[]>(() => {
    if (needle.length < 2) return [];
    const found = new Map<string, Hit>();
    for (const task of local.data ?? []) {
      const rank = ref
        ? task.projects.identifier === ref.identifier && task.sequence_id === ref.sequence ? 3 : 0
        : matchTitle(needle, task.title);
      if (rank > 0) {
        found.set(task.id, {
          id: task.id,
          ref: `${task.projects.identifier}-${task.sequence_id}`,
          title: task.title,
          identifier: task.projects.identifier,
          sequence: task.sequence_id,
          rank,
        });
      }
    }
    for (const task of remote.data ?? []) {
      if (found.has(task.id)) continue;
      found.set(task.id, {
        id: task.id,
        ref: `${task.projects.identifier}-${task.sequence_id}`,
        title: task.title,
        identifier: task.projects.identifier,
        sequence: task.sequence_id,
        rank: 1,
      });
    }
    return [...found.values()].sort((a, b) => b.rank - a.rank).slice(0, MAX_TASKS);
  }, [local.data, needle, ref, remote.data]);

  const projectHits = useMemo(() => {
    const value = normalizeText(needle);
    return projects.filter(
      (project) => normalizeText(project.name).includes(value) || normalizeText(project.identifier).includes(value),
    );
  }, [needle, projects]);

  function go(href: string) {
    onOpenChange(false);
    setText("");
    router.push(href);
  }

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label={strings.title}
      shouldFilter={false}
      overlayClassName="fixed inset-0 z-40 bg-black/30"
      contentClassName="fixed top-[12dvh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-xl"
    >
      <Command.Input
        value={text}
        onValueChange={setText}
        placeholder={strings.placeholder}
        className="w-full border-b bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground"
      />
      <Command.List className="max-h-[60dvh] overflow-y-auto p-1">
        <Command.Empty className="px-2 py-3 text-sm text-muted-foreground">{strings.empty}</Command.Empty>
        {hits.length > 0 && (
          <Command.Group heading={strings.tasks} className={headingClass}>
            {hits.map((hit) => (
              <Command.Item
                key={hit.id}
                value={`task-${hit.id}`}
                onSelect={() => go(`/p/${hit.identifier}/tasks/${hit.sequence}`)}
                className={itemClass}
              >
                <CheckSquare className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="shrink-0 font-mono text-xs text-muted-foreground">{hit.ref}</span>
                <span className="truncate">{hit.title}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {pageHits.length > 0 && (
          <Command.Group heading={strings.pages} className={headingClass}>
            {pageHits.map((page) => (
              <Command.Item
                key={page.id}
                value={`page-${page.id}`}
                onSelect={() => go(`/p/${page.projects.identifier}/docs/${page.id}`)}
                className={itemClass}
              >
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="shrink-0 font-mono text-xs text-muted-foreground">{page.projects.identifier}</span>
                <span className="truncate">{page.title}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {projectHits.length > 0 && (
          <Command.Group heading={strings.projects} className={headingClass}>
            {projectHits.map((project) => (
              <Command.Item
                key={project.id}
                value={`project-${project.id}`}
                onSelect={() => go(`/p/${project.identifier}/tasks`)}
                className={itemClass}
              >
                <FolderKanban className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{strings.goTo(project.name)}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {needle.length === 0 && (
          <Command.Group heading={strings.actions} className={headingClass}>
            <Command.Item value="my-tasks" onSelect={() => go("/my-tasks")} className={itemClass}>
              <CheckSquare className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {t.nav.myTasks}
            </Command.Item>
            <Command.Item value="team" onSelect={() => go("/team")} className={itemClass}>
              <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {t.nav.team}
            </Command.Item>
            {projects.map((project) => (
              <Command.Item
                key={project.id}
                value={`create-${project.id}`}
                onSelect={() => go(`/p/${project.identifier}/tasks?new=1`)}
                className={itemClass}
              >
                <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{strings.createIn(project.name)}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
      </Command.List>
    </Command.Dialog>
  );
}
