"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  addProjectMember,
  createLabel,
  createState,
  deleteLabel,
  deleteState,
  moveState,
  removeProjectMember,
  setProjectLogo,
  updateLabel,
  updateProject,
  updateProjectMember,
  updateState,
} from "@/server/services/projects";
import type { ServiceResult } from "@/server/services/result";
import { unarchiveTask } from "@/server/services/tasks";
import { getSession } from "@/server/session";

/** Cada formulario volta para a mesma tela, com o resultado na URL. */
function finish(identifier: string, result: ServiceResult | ServiceResult<unknown>, section: string): never {
  const path = `/p/${identifier}/settings`;
  if (!result.ok) redirect(`${path}?error=${result.error}#${section}`);
  revalidatePath(path);
  redirect(`${path}?success=1#${section}`);
}

const text = (formData: FormData, key: string) => formData.get(key) as string | null;

export async function updateProjectAction(identifier: string, projectId: string, formData: FormData) {
  const { db } = await getSession();
  const result = await updateProject(db, {
    projectId,
    name: text(formData, "name"),
    identifier: text(formData, "identifier"),
    description: text(formData, "description"),
    color: text(formData, "color"),
  });
  revalidatePath("/", "layout");
  if (result.ok) finish(result.data.identifier, result, "geral");
  finish(identifier, result, "geral");
}

export async function addMemberAction(identifier: string, projectId: string, formData: FormData) {
  const { db } = await getSession();
  finish(
    identifier,
    await addProjectMember(db, { projectId, userId: text(formData, "userId"), role: text(formData, "role") }),
    "membros",
  );
}

export async function updateMemberAction(identifier: string, projectId: string, userId: string, formData: FormData) {
  const { db } = await getSession();
  finish(identifier, await updateProjectMember(db, { projectId, userId, role: text(formData, "role") }), "membros");
}

export async function removeMemberAction(identifier: string, projectId: string, userId: string) {
  const { db } = await getSession();
  finish(identifier, await removeProjectMember(db, { projectId, userId }), "membros");
}

export async function createStateAction(identifier: string, projectId: string, formData: FormData) {
  const { db } = await getSession();
  finish(
    identifier,
    await createState(db, {
      projectId,
      name: text(formData, "name"),
      group: text(formData, "group"),
      color: text(formData, "color"),
    }),
    "estados",
  );
}

export async function updateStateAction(identifier: string, stateId: string, formData: FormData) {
  const { db } = await getSession();
  finish(
    identifier,
    await updateState(db, {
      stateId,
      name: text(formData, "name"),
      group: text(formData, "group"),
      color: text(formData, "color"),
      isDefault: formData.get("isDefault") === "on",
    }),
    "estados",
  );
}

export async function moveStateAction(identifier: string, stateId: string, direction: "up" | "down") {
  const { db } = await getSession();
  finish(identifier, await moveState(db, { stateId, direction }), "estados");
}

export async function deleteStateAction(identifier: string, stateId: string, formData: FormData) {
  const { db } = await getSession();
  finish(identifier, await deleteState(db, { stateId, moveToStateId: text(formData, "moveToStateId") }), "estados");
}

export async function createLabelAction(identifier: string, projectId: string, formData: FormData) {
  const { db } = await getSession();
  finish(
    identifier,
    await createLabel(db, { projectId, name: text(formData, "name"), color: text(formData, "color") }),
    "labels",
  );
}

export async function updateLabelAction(identifier: string, labelId: string, formData: FormData) {
  const { db } = await getSession();
  finish(
    identifier,
    await updateLabel(db, { labelId, name: text(formData, "name"), color: text(formData, "color") }),
    "labels",
  );
}

export async function deleteLabelAction(identifier: string, labelId: string) {
  const { db } = await getSession();
  finish(identifier, await deleteLabel(db, { labelId }), "labels");
}

export async function restoreTaskAction(identifier: string, taskId: string) {
  const { db } = await getSession();
  finish(identifier, await unarchiveTask(db, { taskId }), "arquivadas");
}

/** Chamada pela tela depois do envio ao Storage. Devolve a logo anterior para o navegador apagar. */
export async function setProjectLogoAction(projectId: string, logoPath: string | null) {
  const { db } = await getSession();
  const result = await setProjectLogo(db, { projectId, logoPath });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
