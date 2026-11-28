"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import {
  listAllStates,
  listMyTasks,
  listTeamTasks,
  listWorkspacePeople,
  listWorkspaceProjects,
} from "@/lib/tasks/queries";
import { doneSince } from "@/lib/tasks/team";
import { WORKSPACE_KEY } from "./use-project-data";

const DEBOUNCE_MS = 300;

export const workspaceKeys = {
  team: (workspaceId: string) => [...WORKSPACE_KEY, workspaceId, "team"] as const,
  mine: (workspaceId: string, userId: string) => [...WORKSPACE_KEY, workspaceId, "mine", userId] as const,
  projects: (workspaceId: string) => [...WORKSPACE_KEY, workspaceId, "projects"] as const,
  states: (workspaceId: string) => [...WORKSPACE_KEY, workspaceId, "states"] as const,
  people: (workspaceId: string) => [...WORKSPACE_KEY, workspaceId, "people"] as const,
};

/** staleTime 0: a contagem precisa bater com o board mesmo voltando de outra tela. */
export function useTeamTasks(workspaceId: string, enabled = true) {
  const db = createClient();
  return useQuery({
    queryKey: workspaceKeys.team(workspaceId),
    queryFn: () => listTeamTasks(db, workspaceId, doneSince()),
    staleTime: 0,
    enabled,
  });
}

export function useMyTasks(workspaceId: string, userId: string) {
  const db = createClient();
  return useQuery({
    queryKey: workspaceKeys.mine(workspaceId, userId),
    queryFn: () => listMyTasks(db, workspaceId, userId),
    staleTime: 0,
  });
}

export function useTeamMeta(workspaceId: string) {
  const db = createClient();
  const projects = useQuery({
    queryKey: workspaceKeys.projects(workspaceId),
    queryFn: () => listWorkspaceProjects(db, workspaceId),
  });
  const states = useQuery({ queryKey: workspaceKeys.states(workspaceId), queryFn: () => listAllStates(db) });
  const people = useQuery({
    queryKey: workspaceKeys.people(workspaceId),
    queryFn: () => listWorkspacePeople(db, workspaceId),
  });
  return { projects, states, people };
}

/** Sem filtro de projeto: o Realtime aplica a RLS, e cada pessoa so recebe o que pode ver. */
export function useWorkspaceRealtime() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const db = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let connectedBefore = false;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: WORKSPACE_KEY }), DEBOUNCE_MS);
    };
    const channel = db
      .channel("tasks:workspace")
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, refresh)
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (connectedBefore) refresh();
        connectedBefore = true;
      });
    return () => {
      clearTimeout(timer);
      void db.removeChannel(channel);
    };
  }, [queryClient]);
}

export function useDebounced<T>(value: T, ms = DEBOUNCE_MS): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [ms, value]);
  return debounced;
}
