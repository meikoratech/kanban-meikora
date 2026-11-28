import { notFound } from "next/navigation";
import { ProjectTasks } from "@/components/tasks/project-tasks";
import { getProjectAccess } from "@/server/services/projects";
import { getProject, getSession } from "@/server/session";

/** So os metadados saem daqui. As tasks o navegador le direto, para poupar CPU do Worker. */
export default async function TasksPage({ params }: { params: Promise<{ identifier: string }> }) {
  const { identifier } = await params;
  const project = await getProject(identifier);
  if (!project) notFound();

  const { db, user } = await getSession();
  const access = await getProjectAccess(db, project.workspace_id, project.id, user.id);

  return (
    <ProjectTasks
      project={{
        id: project.id,
        workspaceId: project.workspace_id,
        identifier: project.identifier,
        name: project.name,
      }}
      canWrite={access.canWrite}
      currentUserId={user.id}
    />
  );
}
