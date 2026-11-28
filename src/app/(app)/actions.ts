"use server";

import { redirect } from "next/navigation";
import { markNotifications } from "@/server/services/notifications";
import { createClient } from "@/server/supabase/server";

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

export async function markNotificationsAction(input: unknown) {
  return markNotifications(await createClient(), input);
}
