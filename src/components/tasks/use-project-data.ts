"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import {
  addAttachmentAction,
  addCommentAction,
  archiveTaskAction,
  deleteCommentAction,
  removeAttachmentAction,
  requestAttachmentUploadAction,
  updateCommentAction,
  createTaskAction,
  moveTaskAction,
  reassignTaskAction,
  setTaskAssigneeAction,
  setTaskLabelAction,
  swapTaskLabelAction,
  unarchiveTaskAction,
  updateTaskAction,
} from "@/app/(app)/p/[identifier]/tasks/actions";
import { isTempId } from "@/lib/tasks/columns";
import { sortBetween } from "@/lib/tasks/order";
import {
  getTask,
  listLabels,
  listProjectPeople,
  listSavedViews,
  listStates,
  listTaskHistory,
  listTasks,
  searchTaskIds,
  type TaskDetail,
  type TaskListItem,
} from "@/lib/tasks/queries";
import { createClient } from "@/lib/supabase/browser";
import type { ServiceError } from "@/server/services/result";

export type ProjectRef = { id: string; workspaceId: string; identifier: string; name: string };
export type Priority = TaskListItem["priority"];

const MUTATION_KEY = ["task-write"];
const REALTIME_DEBOUNCE_MS = 200;

const keys = {
  all: (projectId: string) => ["project", projectId] as const,
  tasks: (projectId: string) => ["project", projectId, "tasks"] as const,
  taskDetails: (projectId: string) => ["project", projectId, "task"] as const,
  task: (projectId: string, seq: number) => ["project", projectId, "task", seq] as const,
  states: (projectId: string) => ["project", projectId, "states"] as const,
  labels: (projectId: string) => ["project", projectId, "labels"] as const,
  people: (projectId: string) => ["project", projectId, "people"] as const,
  search: (projectId: string) => ["project", projectId, "search"] as const,
  views: (projectId: string) => ["project", projectId, "views"] as const,
};

/** Dados entre projetos: qualquer escrita daqui deixa a Equipe e as Minhas tasks velhas. */
export const WORKSPACE_KEY = ["workspace"] as const;

export function useProjectData(project: ProjectRef) {
  const db = createClient();
  // staleTime 0: fora desta tela nao ha canal do Realtime, e o cache pode ter ficado para tras.
  const tasks = useQuery({ queryKey: keys.tasks(project.id), queryFn: () => listTasks(db, project.id), staleTime: 0 });
  const states = useQuery({ queryKey: keys.states(project.id), queryFn: () => listStates(db, project.id) });
  const labels = useQuery({ queryKey: keys.labels(project.id), queryFn: () => listLabels(db, project.id) });
  const people = useQuery({
    queryKey: keys.people(project.id),
    queryFn: () => listProjectPeople(db, project.workspaceId, project.id),
  });
  return { tasks, states, labels, people };
}

/** Tasks que o banco acha pela descricao. Sem resposta ainda, o titulo ja filtra. */
export function useTextHits(projectId: string, q: string) {
  const db = createClient();
  const { data } = useQuery({
    queryKey: [...keys.search(projectId), q],
    queryFn: () => searchTaskIds(db, projectId, q),
    enabled: q.length >= 2,
  });
  return useMemo(() => (data && q.length >= 2 ? new Set(data) : null), [data, q]);
}

export function useSavedViews(projectId: string) {
  const db = createClient();
  const queryClient = useQueryClient();
  const views = useQuery({ queryKey: keys.views(projectId), queryFn: () => listSavedViews(db, projectId) });
  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: keys.views(projectId) }),
    [projectId, queryClient],
  );
  return { views, refresh };
}

export function useTaskDetail(projectId: string, seq: number) {
  const db = createClient();
  return useQuery({ queryKey: keys.task(projectId, seq), queryFn: () => getTask(db, projectId, seq) });
}

const HISTORY_LIMIT = 50;
const historyKey = (projectId: string, seq: number) => [...keys.task(projectId, seq), "history"] as const;

/** Fica sob a chave da task: o evento do Realtime tambem traz o que veio do Claude. */
export function useTaskHistory(projectId: string, seq: number, taskId: string) {
  const db = createClient();
  return useQuery({
    queryKey: historyKey(projectId, seq),
    queryFn: () => listTaskHistory(db, taskId, HISTORY_LIMIT),
  });
}

export type UploadOutcome = "ok" | ServiceError;

/**
 * Comentarios e anexos. Cada escrita espera o servidor e recarrega o historico:
 * o comentario precisa do id e do canal que o banco grava.
 */
export function useTaskHistoryActions(projectId: string, seq: number, taskId: string) {
  const queryClient = useQueryClient();
  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: keys.task(projectId, seq) }),
    [projectId, queryClient, seq],
  );

  const run = useCallback(
    async (call: () => Promise<{ ok: true } | { ok: false; error: ServiceError }>): Promise<UploadOutcome> => {
      try {
        const result = await call();
        return result.ok ? "ok" : result.error;
      } catch {
        return "failed";
      } finally {
        void refresh();
      }
    },
    [refresh],
  );

  const addComment = useCallback(
    (bodyMd: string) => run(() => addCommentAction({ taskId, bodyMd })),
    [run, taskId],
  );
  const updateComment = useCallback(
    (commentId: string, bodyMd: string) => run(() => updateCommentAction({ commentId, bodyMd })),
    [run],
  );
  const deleteComment = useCallback((commentId: string) => run(() => deleteCommentAction({ commentId })), [run]);

  /**
   * URL assinada pelo servidor, envio direto do navegador ao Storage, e o registro.
   * Devolve o caminho no Storage, que a imagem da descricao usa como `attachment:<caminho>`.
   */
  const sendFile = useCallback(
    async (file: File): Promise<{ outcome: UploadOutcome; path: string | null }> => {
      let path: string | null = null;
      const outcome = await run(async () => {
        const signed = await requestAttachmentUploadAction({ taskId, fileName: file.name, sizeBytes: file.size });
        if (!signed.ok) return signed;
        const sent = await createClient()
          .storage.from("attachments")
          .uploadToSignedUrl(signed.data.path, signed.data.token, file, { contentType: file.type || undefined });
        if (sent.error) return { ok: false, error: "failed" } as const;
        const added = await addAttachmentAction({ taskId, path: signed.data.path, fileName: file.name });
        if (added.ok) path = signed.data.path;
        return added;
      });
      return { outcome, path };
    },
    [run, taskId],
  );
  const upload = useCallback(async (file: File) => (await sendFile(file)).outcome, [sendFile]);
  const uploadImage = useCallback(async (file: File) => (await sendFile(file)).path, [sendFile]);
  const removeAttachment = useCallback(
    (attachmentId: string) => run(() => removeAttachmentAction({ attachmentId })),
    [run],
  );

  return { addComment, updateComment, deleteComment, upload, uploadImage, removeAttachment };
}

/** Leitura vai direto ao Storage com o token da pessoa: a policy do bucket decide. */
export async function openAttachment(path: string, fileName: string) {
  const { data, error } = await createClient()
    .storage.from("attachments")
    .createSignedUrl(path, 60, { download: fileName });
  if (error || !data) return false;
  const link = document.createElement("a");
  link.href = data.signedUrl;
  link.rel = "noopener";
  link.click();
  return true;
}

/**
 * Cada evento so invalida o cache: a leitura passa de novo pela RLS. Enquanto ha
 * escrita em andamento o evento e ignorado, porque o fim da escrita ja recarrega.
 */
export function useTasksRealtime(projectId: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const db = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let connectedBefore = false;

    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (queryClient.isMutating({ mutationKey: MUTATION_KEY }) > 0) return;
        void queryClient.invalidateQueries({ queryKey: keys.tasks(projectId) });
        void queryClient.invalidateQueries({ queryKey: keys.taskDetails(projectId) });
        void queryClient.invalidateQueries({ queryKey: keys.search(projectId) });
      }, REALTIME_DEBOUNCE_MS);
    };

    const channel = db
      .channel(`tasks:${projectId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tasks", filter: `project_id=eq.${projectId}` },
        refresh,
      )
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        // Ao reconectar, pode ter havido mudanca enquanto o canal estava fora.
        if (connectedBefore) refresh();
        connectedBefore = true;
      });

    return () => {
      clearTimeout(timer);
      void db.removeChannel(channel);
    };
  }, [projectId, queryClient]);
}

class ActionFailure extends Error {
  constructor(readonly code: ServiceError) {
    super(code);
  }
}

type ActionResult = { ok: true } | { ok: false; error: ServiceError };

let tempCounter = 0;
export { isTempId };

/** Toda escrita: aplica no cache na hora, chama a action e reconcilia com o banco no fim. */
export function useTaskActions(project: ProjectRef, onError: (code: ServiceError) => void) {
  const queryClient = useQueryClient();
  const projectId = project.id;

  const { mutate } = useMutation<ActionResult, Error, () => Promise<ActionResult>>({
    mutationKey: MUTATION_KEY,
    mutationFn: async (run) => {
      const result = await run();
      if (!result.ok) throw new ActionFailure(result.error);
      return result;
    },
    onError: (error) => onError(error instanceof ActionFailure ? error.code : "failed"),
    onSettled: () => {
      // Com outras escritas na fila, quem recarrega e a ultima delas.
      if (queryClient.isMutating({ mutationKey: MUTATION_KEY }) > 1) return;
      void queryClient.invalidateQueries({ queryKey: keys.all(projectId) });
      void queryClient.invalidateQueries({ queryKey: WORKSPACE_KEY });
    },
  });

  const patchList = useCallback(
    (patch: (tasks: TaskListItem[]) => TaskListItem[]) => {
      void queryClient.cancelQueries({ queryKey: keys.tasks(projectId) });
      queryClient.setQueryData<TaskListItem[]>(keys.tasks(projectId), (old) => old && patch(old));
    },
    [projectId, queryClient],
  );

  /** Atualiza a task nas duas visoes do cache: lista e detalhe. */
  const patchTask = useCallback(
    (taskId: string, patch: Partial<TaskListItem & TaskDetail>) => {
      patchList((tasks) => tasks.map((task) => (task.id === taskId ? { ...task, ...patch } : task)));
      void queryClient.cancelQueries({ queryKey: keys.taskDetails(projectId) });
      queryClient.setQueriesData<TaskDetail | null>({ queryKey: keys.taskDetails(projectId) }, (old) =>
        old && old.id === taskId ? { ...old, ...patch } : old,
      );
    },
    [patchList, projectId, queryClient],
  );

  const create = useCallback(
    (input: {
      title: string;
      stateId: string;
      parentId?: string;
      assigneeId?: string;
      assigneeIds?: string[];
      priority?: Priority;
      labelId?: string;
      labelIds?: string[];
      dueDate?: string;
      descriptionMd?: string;
    }): TaskListItem => {
      tempCounter += 1;
      const now = new Date().toISOString();
      const current = queryClient.getQueryData<TaskListItem[]>(keys.tasks(projectId)) ?? [];
      const last = current.filter((task) => task.state_id === input.stateId).at(-1);
      const created: TaskListItem = {
        id: `temp-${tempCounter}`,
        project_id: projectId,
        sequence_id: 0,
        parent_id: input.parentId ?? null,
        title: input.title,
        state_id: input.stateId,
        priority: input.priority ?? "none",
        due_date: input.dueDate ?? null,
        sort_order: sortBetween(last?.sort_order ?? null, null),
        completed_at: null,
        archived_at: null,
        created_at: now,
        updated_at: now,
        cover_path: null,
        task_assignees: [...new Set([...(input.assigneeIds ?? []), ...(input.assigneeId ? [input.assigneeId] : [])])].map(
          (userId) => ({ user_id: userId }),
        ),
        task_labels: [...new Set([...(input.labelIds ?? []), ...(input.labelId ? [input.labelId] : [])])].map((labelId) => ({
          label_id: labelId,
        })),
      };
      patchList((tasks) => [...tasks, created]);
      mutate(async () => {
        const result = await createTaskAction({ projectId, ...input });
        return result.ok ? { ok: true } : result;
      });
      return created;
    },
    [mutate, patchList, projectId, queryClient],
  );

  const update = useCallback(
    (
      taskId: string,
      fields: { title?: string; descriptionMd?: string; priority?: Priority; dueDate?: string | null },
    ) => {
      patchTask(taskId, {
        ...(fields.title !== undefined && { title: fields.title }),
        ...(fields.descriptionMd !== undefined && { description_md: fields.descriptionMd }),
        ...(fields.priority !== undefined && { priority: fields.priority }),
        ...(fields.dueDate !== undefined && { due_date: fields.dueDate }),
      });
      mutate(() => updateTaskAction({ taskId, ...fields }));
    },
    [mutate, patchTask],
  );

  /** O servidor recalcula a posicao. A daqui so serve para a tela nao piscar. */
  const move = useCallback(
    (taskId: string, stateId: string, prevId: string | null, nextId: string | null) => {
      const current = queryClient.getQueryData<TaskListItem[]>(keys.tasks(projectId)) ?? [];
      const sortOf = (id: string | null) => current.find((task) => task.id === id)?.sort_order ?? null;
      const lastInColumn = current.filter((task) => task.state_id === stateId && task.id !== taskId).at(-1);
      const prev = prevId ? sortOf(prevId) : nextId ? null : (lastInColumn?.sort_order ?? null);
      patchTask(taskId, { state_id: stateId, sort_order: sortBetween(prev, sortOf(nextId)) });
      mutate(() => moveTaskAction({ taskId, stateId, prevId, nextId }));
    },
    [mutate, patchTask, projectId, queryClient],
  );

  const archive = useCallback(
    (taskId: string) => {
      patchList((tasks) => tasks.filter((task) => task.id !== taskId && task.parent_id !== taskId));
      mutate(() => archiveTaskAction({ taskId }));
    },
    [mutate, patchList],
  );

  const unarchive = useCallback(
    (taskId: string) => {
      mutate(() => unarchiveTaskAction({ taskId }));
    },
    [mutate],
  );

  const setAssignee = useCallback(
    (task: Pick<TaskDetail, "id" | "task_assignees">, userId: string, assigned: boolean) => {
      const others = task.task_assignees.filter((row) => row.user_id !== userId);
      patchTask(task.id, { task_assignees: assigned ? [...others, { user_id: userId }] : others });
      mutate(() => setTaskAssigneeAction({ taskId: task.id, userId, assigned }));
    },
    [mutate, patchTask],
  );

  const setLabel = useCallback(
    (task: Pick<TaskDetail, "id" | "task_labels">, labelId: string, attached: boolean) => {
      const others = task.task_labels.filter((row) => row.label_id !== labelId);
      patchTask(task.id, { task_labels: attached ? [...others, { label_id: labelId }] : others });
      mutate(() => setTaskLabelAction({ taskId: task.id, labelId, attached }));
    },
    [mutate, patchTask],
  );

  /** Arrastar entre raias de pessoa: quem estava na raia de origem sai, os demais ficam. */
  const reassign = useCallback(
    (task: Pick<TaskDetail, "id" | "task_assignees">, fromUserId: string | null, toUserId: string | null) => {
      const others = task.task_assignees.filter((row) => row.user_id !== fromUserId && row.user_id !== toUserId);
      patchTask(task.id, { task_assignees: toUserId ? [...others, { user_id: toUserId }] : others });
      mutate(() => reassignTaskAction({ taskId: task.id, fromUserId, toUserId }));
    },
    [mutate, patchTask],
  );

  const swapLabel = useCallback(
    (task: Pick<TaskDetail, "id" | "task_labels">, fromLabelId: string | null, toLabelId: string | null) => {
      const others = task.task_labels.filter((row) => row.label_id !== fromLabelId && row.label_id !== toLabelId);
      patchTask(task.id, { task_labels: toLabelId ? [...others, { label_id: toLabelId }] : others });
      mutate(() => swapTaskLabelAction({ taskId: task.id, fromLabelId, toLabelId }));
    },
    [mutate, patchTask],
  );

  return { create, update, move, archive, unarchive, setAssignee, setLabel, reassign, swapLabel };
}

export type TaskActions = ReturnType<typeof useTaskActions>;
