import { TeamView } from "@/components/tasks/team-view";
import { t } from "@/lib/strings-pt";
import { getSession } from "@/server/session";

/** So a identidade sai daqui. As tasks o navegador le direto, para poupar CPU do Worker. */
export default async function TeamPage() {
  const { workspaceId } = await getSession();
  if (!workspaceId) return <p className="p-4 text-sm text-muted-foreground">{t.projects.noWorkspace}</p>;
  return <TeamView workspaceId={workspaceId} />;
}
