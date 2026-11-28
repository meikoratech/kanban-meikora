"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { confirmTotp, enrollTotp, removeTotp } from "@/server/services/mfa";
import { getSession } from "@/server/session";

const PATH = "/settings/security";

export async function startTotpAction() {
  const { db } = await getSession();
  return enrollTotp(db);
}

export async function confirmTotpAction(input: { factorId: string; code: string }) {
  const { db } = await getSession();
  const result = await confirmTotp(db, input);
  if (result.ok) revalidatePath(PATH);
  return result;
}

export async function removeTotpAction(formData: FormData) {
  const { db } = await getSession();
  const result = await removeTotp(db, { factorId: formData.get("factorId") });
  if (!result.ok) redirect(`${PATH}?error=${result.error}`);
  revalidatePath(PATH);
  redirect(`${PATH}?success=disabled`);
}
