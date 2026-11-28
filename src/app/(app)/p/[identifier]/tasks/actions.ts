"use server";

import {
  archiveTask,
  createTask,
  moveTask,
  reassignTask,
  setTaskAssignee,
  setTaskLabel,
  swapTaskLabel,
  unarchiveTask,
  updateTask,
} from "@/server/services/tasks";
import { addAttachment, removeAttachment, requestAttachmentUpload } from "@/server/services/attachments";
import { addComment, deleteComment, updateComment } from "@/server/services/comments";
import { createSavedView, deleteSavedView, updateSavedView } from "@/server/services/views";
import { createClient } from "@/server/supabase/server";

// So traduzem a chamada para o servico. Quem valida e o Zod, e quem autoriza e a RLS.

export async function createTaskAction(input: unknown) {
  return createTask(await createClient(), input);
}

export async function updateTaskAction(input: unknown) {
  return updateTask(await createClient(), input);
}

export async function moveTaskAction(input: unknown) {
  return moveTask(await createClient(), input);
}

export async function archiveTaskAction(input: unknown) {
  return archiveTask(await createClient(), input);
}

export async function unarchiveTaskAction(input: unknown) {
  return unarchiveTask(await createClient(), input);
}

export async function setTaskAssigneeAction(input: unknown) {
  return setTaskAssignee(await createClient(), input);
}

export async function setTaskLabelAction(input: unknown) {
  return setTaskLabel(await createClient(), input);
}

export async function reassignTaskAction(input: unknown) {
  return reassignTask(await createClient(), input);
}

export async function swapTaskLabelAction(input: unknown) {
  return swapTaskLabel(await createClient(), input);
}

export async function createSavedViewAction(input: unknown) {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user) return { ok: false, error: "forbidden" } as const;
  return createSavedView(db, { ...(input as object), ownerId: data.user.id });
}

export async function updateSavedViewAction(input: unknown) {
  return updateSavedView(await createClient(), input);
}

export async function deleteSavedViewAction(input: unknown) {
  return deleteSavedView(await createClient(), input);
}

export async function addCommentAction(input: unknown) {
  return addComment(await createClient(), input);
}

export async function updateCommentAction(input: unknown) {
  return updateComment(await createClient(), input);
}

export async function deleteCommentAction(input: unknown) {
  return deleteComment(await createClient(), input);
}

export async function requestAttachmentUploadAction(input: unknown) {
  return requestAttachmentUpload(await createClient(), input);
}

export async function addAttachmentAction(input: unknown) {
  return addAttachment(await createClient(), input);
}

export async function removeAttachmentAction(input: unknown) {
  return removeAttachment(await createClient(), input);
}
