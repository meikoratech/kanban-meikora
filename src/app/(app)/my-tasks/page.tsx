import { MyTasks } from "@/components/tasks/my-tasks";
import { t } from "@/lib/strings-pt";
import { getSession } from "@/server/session";

/** So a identidade sai daqui. As tasks o navegador le direto, para poupar CPU do Worker. */
export default async function MyTasksPage() {
  const { user, workspaceId } = await getSession();
  if (!workspaceId) return <p className="p-4 text-sm text-muted-foreground">{t.projects.noWorkspace}</p>;
  return <MyTasks workspaceId={workspaceId} userId={user.id} />;
}
