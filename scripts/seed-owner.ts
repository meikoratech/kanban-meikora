// Cria o workspace e convida o dono. Roda uma unica vez em cada ambiente.
// Uso: npm run seed:owner -- dono@exemplo.com "Nome do workspace" slug
import { createAdminClient } from "../src/server/supabase/admin.ts";

const [email, name = "Meikora", slug = "meikora"] = process.argv.slice(2);
if (!email) {
  console.error('Uso: npm run seed:owner -- dono@exemplo.com "Nome do workspace" slug');
  process.exit(1);
}
const owner = email.trim().toLowerCase();

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const admin = createAdminClient();

const { data: workspace, error: workspaceError } = await admin
  .from("workspaces")
  .upsert({ name, slug }, { onConflict: "slug", ignoreDuplicates: false })
  .select("id")
  .single();
if (workspaceError || !workspace) fail(`Falha ao criar o workspace: ${workspaceError?.message}`);

const { count } = await admin
  .from("workspace_members")
  .select("user_id", { count: "exact", head: true })
  .eq("workspace_id", workspace.id)
  .eq("role", "owner");
if (count) fail("Este workspace já tem dono. O seed só roda uma vez.");

const { error: invitationError } = await admin
  .from("invitations")
  .upsert(
    { workspace_id: workspace.id, email: owner, role: "owner", accepted_at: null },
    { onConflict: "workspace_id,email" },
  );
if (invitationError) fail(`Falha ao gravar o convite: ${invitationError.message}`);

const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(owner);
if (inviteError?.code === "email_exists") {
  console.log(`${owner} já tinha conta e virou dono de ${name}.`);
} else if (inviteError) {
  fail(`O convite foi gravado, mas o e-mail falhou: ${inviteError.message}`);
} else {
  console.log(`Convite enviado para ${owner} como dono de ${name}.`);
}
