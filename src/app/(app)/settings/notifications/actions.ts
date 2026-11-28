"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { PREFERENCE_KEYS, updatePreferences } from "@/server/services/notification-preferences";
import { getSession } from "@/server/session";

const PATH = "/settings/notifications";

export async function savePreferencesAction(formData: FormData) {
  const { db, user } = await getSession();
  const input = Object.fromEntries(PREFERENCE_KEYS.map((key) => [key, formData.get(key) === "on"]));
  const result = await updatePreferences(db, user.id, input);
  if (!result.ok) redirect(`${PATH}?error=${result.error}`);

  revalidatePath(PATH);
  redirect(`${PATH}?success=saved`);
}
