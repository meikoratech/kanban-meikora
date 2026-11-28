import { redirect } from "next/navigation";

export default async function ProjectPage({ params }: { params: Promise<{ identifier: string }> }) {
  const { identifier } = await params;
  redirect(`/p/${identifier}/tasks`);
}
