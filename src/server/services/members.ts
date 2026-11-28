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

/**
 * Grava o convite com o token de quem convida: a RLS decide se a pessoa pode.
 * So depois disso o Auth envia o e-mail. Convidar de novo renova o mesmo convite.
 */
export async function saveInvitation(db: Db, invitedBy: string, input: unknown): Promise<SaveInvitationResult> {
  const parsed = inviteInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const { workspaceId, email, role, projectIds } = parsed.data;
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await db.from("invitations").upsert(
    {
      workspace_id: workspaceId,
      email,
      role,
      project_ids: projectIds,
      invited_by: invitedBy,
      expires_at: expiresAt,
      accepted_at: null,
    },
    { onConflict: "workspace_id,email" },
  );

  if (!error) return { ok: true, email };
  if (error.code === "42501") return { ok: false, error: "forbidden" };
  console.error("Falha ao gravar convite:", error.code);
  return { ok: false, error: "failed" };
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
