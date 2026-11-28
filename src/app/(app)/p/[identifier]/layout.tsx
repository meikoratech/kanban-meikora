import { notFound } from "next/navigation";
import { ProjectMark } from "@/components/app/project-mark";
import { ProjectTabs } from "@/components/app/project-tabs";
import { getProject } from "@/server/session";

export default async function ProjectLayout({
  params,
  children,
}: {
  params: Promise<{ identifier: string }>;
  children: React.ReactNode;
}) {
  const { identifier } = await params;
  const project = await getProject(identifier);
  if (!project) notFound();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b px-4 pt-3">
        <h1 className="flex items-center gap-2 pb-2 font-semibold">
          <ProjectMark color={project.color} logoPath={project.logo_path} size="md" />
          {project.name}
        </h1>
        <ProjectTabs identifier={project.identifier} />
      </header>
      {children}
    </div>
  );
}
