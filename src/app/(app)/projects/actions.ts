"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createProject } from "@/server/services/projects";
import { getSession } from "@/server/session";

export async function createProjectAction(formData: FormData) {
  const { db, workspaceId } = await getSession();
  const result = await createProject(db, {
    workspaceId,
    name: formData.get("name"),
    identifier: formData.get("identifier"),
    description: formData.get("description"),
    color: formData.get("color"),
  });
  if (!result.ok) redirect(`/projects?error=${result.error}`);

  revalidatePath("/", "layout");
  redirect(`/p/${result.data.identifier}/tasks`);
}
