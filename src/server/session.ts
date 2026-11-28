import { redirect } from "next/navigation";
import { cache } from "react";
import { needsSecondFactor, sessionAal } from "@/server/services/mfa";
import { createClient } from "@/server/supabase/server";

/** Pessoa e workspace da requisicao. O layout e a pagina compartilham a mesma leitura. */
export const getSession = cache(async () => {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user) redirect("/login");
  // Com a verificacao em duas etapas ligada, a RLS nao entrega nada sem o codigo.
  if (needsSecondFactor(data.user, await sessionAal(db))) redirect("/login/mfa");

  const { data: membership } = await db
    .from("workspace_members")
    .select("workspace_id, role")
    .eq("user_id", data.user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle();

  return {
    db,
    user: data.user,
    workspaceId: membership?.workspace_id ?? null,
    workspaceRole: membership?.role ?? null,
  };
});

/** Projeto pelo identificador da URL. A RLS esconde o que a pessoa nao pode ver. */
export const getProject = cache(async (identifier: string) => {
  const { db, workspaceId } = await getSession();
  if (!workspaceId) return null;
  const { data } = await db
    .from("projects")
    .select("id, workspace_id, name, identifier, description, color, logo_path")
    .eq("workspace_id", workspaceId)
    .eq("identifier", identifier.toUpperCase())
    .is("archived_at", null)
    .maybeSingle();
  return data;
});
