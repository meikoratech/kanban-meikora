import { notFound } from "next/navigation";
import { ProjectDocs } from "@/components/docs/project-docs";
import { getProjectAccess } from "@/server/services/projects";
import { getProject, getSession } from "@/server/session";

/** So os metadados saem daqui. As paginas o navegador le direto, para poupar CPU do Worker. */
export default async function DocsPage({ params }: { params: Promise<{ identifier: string; pageId?: string }> }) {
  const { identifier, pageId } = await params;
  const project = await getProject(identifier);
  if (!project) notFound();

  const { db, user } = await getSession();
  const access = await getProjectAccess(db, project.workspace_id, project.id, user.id);

  return (
    <ProjectDocs
      project={{ id: project.id, workspaceId: project.workspace_id, identifier: project.identifier, name: project.name }}
      pageId={pageId ?? null}
      canWrite={access.canWrite}
    />
  );
}
