"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { revokeConnection } from "@/server/services/connections";
import { getSession } from "@/server/session";

export async function revokeConnectionAction(formData: FormData) {
  const { db } = await getSession();
  const result = await revokeConnection(db, { clientId: formData.get("clientId") });
  if (!result.ok) redirect("/settings/connections?error=revoke");

  revalidatePath("/settings/connections");
  redirect("/settings/connections?success=revoked");
}
