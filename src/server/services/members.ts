import { z } from "zod";
import { emailSchema } from "@/lib/auth/validation";
import type { Db } from "./db";

const INVITE_DAYS = 7;

const inviteInput = z.object({
  workspaceId: z.uuid(),
  email: emailSchema,
  role: z.enum(["owner", "admin", "member"]),
  projectIds: z.array(z.uuid()).max(100).default([]),
});

export type SaveInvitationResult =
  | { ok: true; email: string }
  | { ok: false; error: "invalid" | "forbidden" | "failed" };

function failure(error: { code: string }): SaveInvitationResult {
  if (error.code === "42501") return { ok: false, error: "forbidden" };
  console.error("Falha ao gravar convite:", error.code);
  return { ok: false, error: "failed" };
}

/**
 * Grava o convite com o token de quem convida: a RLS decide se a pessoa pode.
 * So depois disso o Auth envia o e-mail. Convidar de novo renova o mesmo convite.
 *
 * Sem upsert: o `on conflict do update` do PostgREST reescreve todas as colunas,
 * e `workspace_id` e `email` nao tem grant de update (0014). Por isso insere e,
 * se o convite ja existe, atualiza so as colunas editaveis.
 */
export async function saveInvitation(db: Db, invitedBy: string, input: unknown): Promise<SaveInvitationResult> {
  const parsed = inviteInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const { workspaceId, email, role, projectIds } = parsed.data;
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const editable = {
    role,
    project_ids: projectIds,
    invited_by: invitedBy,
    expires_at: expiresAt,
    accepted_at: null,
  };

  const inserted = await db.from("invitations").insert({ workspace_id: workspaceId, email, ...editable });
  if (!inserted.error) return { ok: true, email };
  if (inserted.error.code !== "23505") return failure(inserted.error);

  // Ja existe convite para esse e-mail no workspace: renova. Zero linhas e recusa da RLS.
  const renewed = await db
    .from("invitations")
    .update(editable)
    .eq("workspace_id", workspaceId)
    .eq("email", email)
    .select("id");
  if (renewed.error) return failure(renewed.error);
  if (!renewed.data?.length) return { ok: false, error: "forbidden" };
  return { ok: true, email };
}

/** Tudo que a tela de membros precisa. Quem nao e admin recebe convites e projetos vazios. */
export async function getMembersOverview(db: Db, userId: string) {
  const { data: membership } = await db
    .from("workspace_members")
    .select("workspace_id, role, workspaces(name)")
    .eq("user_id", userId)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!membership) return null;

  const workspaceId = membership.workspace_id;
  const canInvite = membership.role === "owner" || membership.role === "admin";

  const [members, invitations, projects] = await Promise.all([
    db
      .from("workspace_members")
      .select("user_id, role, profiles(full_name, email)")
      .eq("workspace_id", workspaceId)
      .order("created_at"),
    canInvite
      ? db
          .from("invitations")
          .select("id, email, role, accepted_at, created_at")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    canInvite
      ? db
          .from("projects")
          .select("id, name, identifier")
          .eq("workspace_id", workspaceId)
          .is("archived_at", null)
          .order("name")
      : Promise.resolve({ data: [] }),
  ]);

  return {
    workspaceId,
    workspaceName: membership.workspaces?.name ?? "",
    role: membership.role,
    canInvite,
    members: members.data ?? [],
    invitations: invitations.data ?? [],
    projects: projects.data ?? [],
  };
}
