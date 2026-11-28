import { z } from "zod";
import type { Db } from "./db";
import { dbFailure, fail, type ServiceResult } from "./result";

export const PREFERENCE_KEYS = [
  "email_assigned",
  "email_state_changed",
  "email_commented",
  "email_mentioned",
  "email_due_reminders",
  "daily_digest",
] as const;
export type PreferenceKey = (typeof PREFERENCE_KEYS)[number];
export type Preferences = Record<PreferenceKey, boolean>;

const preferencesInput = z.object(
  Object.fromEntries(PREFERENCE_KEYS.map((key) => [key, z.boolean()])) as Record<PreferenceKey, z.ZodBoolean>,
);

/** Preferencias de e-mail da pessoa. A linha nasce com o usuario (handle_new_user). */
export async function getPreferences(db: Db, userId: string): Promise<ServiceResult<Preferences>> {
  const { data, error } = await db
    .from("notification_preferences")
    .select(PREFERENCE_KEYS.join(", "))
    .eq("user_id", userId)
    .maybeSingle<Preferences>();
  if (error) return dbFailure(error, "ler preferencias");
  if (!data) return fail("not_found");
  return { ok: true, data };
}

/** Grava as seis chaves de uma vez. A RLS so deixa mexer na propria linha. */
export async function updatePreferences(db: Db, userId: string, input: unknown): Promise<ServiceResult> {
  const parsed = preferencesInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { data, error } = await db
    .from("notification_preferences")
    .update(parsed.data)
    .eq("user_id", userId)
    .select("user_id");
  if (error) return dbFailure(error, "gravar preferencias");
  if (data.length === 0) return fail("forbidden");
  return { ok: true };
}
