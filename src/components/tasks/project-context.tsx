"use client";

import { createContext, useContext } from "react";
import type { ProjectLabel, ProjectPerson, ProjectState, TaskListItem } from "@/lib/tasks/queries";
import type { ProjectRef, TaskActions } from "./use-project-data";

export type ProjectContextValue = {
  project: ProjectRef;
  canWrite: boolean;
  currentUserId: string;
  /** A task aparece com os filtros atuais? */
  isVisible: (task: TaskListItem) => boolean;
  tasks: TaskListItem[];
  states: ProjectState[];
  labels: ProjectLabel[];
  people: ProjectPerson[];
  actions: TaskActions;
  taskHref: (seq: number) => string;
  openTask: (seq: number) => void;
  notify: (notice: { text: string; undo?: () => void }) => void;
};

const ProjectContext = createContext<ProjectContextValue | null>(null);

export const ProjectContextProvider = ProjectContext.Provider;

export function useProject() {
  const value = useContext(ProjectContext);
  if (!value) throw new Error("useProject fora de ProjectContextProvider");
  return value;
}
