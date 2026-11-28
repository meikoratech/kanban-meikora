import { PageHeader } from "@/components/app/page-header";
import { FolderKanban } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { NewProjectDialog } from "@/components/app/new-project-dialog";
import { ProjectsOverview } from "@/components/tasks/projects-overview";
import { t } from "@/lib/strings-pt";
import { getSession } from "@/server/session";

const strings = t.projects;
const errors = t.common.errors;

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { db, workspaceId, workspaceRole } = await getSession();
  if (!workspaceId) {
    return <p className="p-6 text-sm">{strings.noWorkspace}</p>;
  }

  const { data: projects } = await db
    .from("projects")
    .select("id, name, identifier, description, color, logo_path")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .order("name");

  const canCreate = workspaceRole === "owner" || workspaceRole === "admin";
  const errorMessage = error && error in errors ? errors[error as keyof typeof errors] : null;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-6">
      <PageHeader icon={FolderKanban} title={strings.title} description={strings.overview.subtitle}>
        {canCreate && <NewProjectDialog errorMessage={errorMessage} />}
      </PageHeader>

      {projects?.length ? (
        <ProjectsOverview workspaceId={workspaceId} projects={projects} />
      ) : (
        <EmptyState icon={FolderKanban} title={strings.empty} hint={canCreate ? strings.emptyAdmin : strings.emptyMember} />
      )}
    </div>
  );
}
