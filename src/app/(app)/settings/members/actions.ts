"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveInvitation } from "@/server/services/members";
import { createAdminClient } from "@/server/supabase/admin";
import { createClient } from "@/server/supabase/server";

const PATH = "/settings/members";

export async function inviteAction(formData: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");

  const saved = await saveInvitation(supabase, data.user.id, {
    workspaceId: formData.get("workspaceId"),
    email: formData.get("email"),
    role: formData.get("role"),
    projectIds: formData.getAll("projectIds"),
  });
  if (!saved.ok) redirect(`${PATH}?error=${saved.error}`);

  // A RLS ja aprovou o convite acima. A service role so dispara o e-mail do Auth.
  let outcome = "sent";
  try {
    const { error } = await createAdminClient().auth.admin.inviteUserByEmail(saved.email);
    if (error?.code === "email_exists") {
      // O trigger da tabela de convites ja aplicou o acesso de quem tem conta.
      outcome = "existing";
    } else if (error) {
      throw new Error(error.code ?? error.message);
    }
  } catch (error) {
    console.error("Falha ao enviar convite:", error instanceof Error ? error.message : "erro desconhecido");
    redirect(`${PATH}?error=failed`);
  }

  revalidatePath(PATH);
  redirect(`${PATH}?success=${outcome}`);
}
