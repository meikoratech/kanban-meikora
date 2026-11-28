"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { updateOwnName } from "@/server/services/profiles";
import { getSession } from "@/server/session";

const PATH = "/settings/profile";

export async function updateNameAction(formData: FormData) {
  const { db, user } = await getSession();
  const result = await updateOwnName(db, { userId: user.id, fullName: formData.get("fullName") });
  if (!result.ok) redirect(`${PATH}?error=${result.error === "invalid" ? "invalid" : "failed"}`);
  // O nome aparece em todo o app: barra lateral, boards, comentarios.
  revalidatePath("/", "layout");
  redirect(`${PATH}?success=saved`);
}
