import { UsersRound } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { redirect } from "next/navigation";
import { ErrorMessage, Field, SuccessMessage } from "@/components/forms/field";
import { t } from "@/lib/strings-pt";
import { getMembersOverview } from "@/server/services/members";
import { createClient } from "@/server/supabase/server";
import { inviteAction } from "./actions";

const strings = t.members;
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const { error, success } = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const overview = await getMembersOverview(supabase, auth.user.id);
  if (!overview) return <p>{strings.noWorkspace}</p>;

  const errorMessage = error && error in strings.errors ? strings.errors[error as keyof typeof strings.errors] : null;
  const successMessage = success && success in strings.success ? strings.success[success as keyof typeof strings.success] : null;
  const roles = overview.role === "owner" ? (["member", "admin", "owner"] as const) : (["member", "admin"] as const);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 md:p-6">
      <PageHeader icon={UsersRound} title={`${strings.title}: ${overview.workspaceName}`} />
      {errorMessage && <ErrorMessage>{errorMessage}</ErrorMessage>}
      {successMessage && <SuccessMessage>{successMessage}</SuccessMessage>}

      {overview.canInvite && (
        <section className="panel space-y-3 p-5">
          <h2 className="text-base font-semibold">{strings.inviteTitle}</h2>
          <form action={inviteAction} className="max-w-sm space-y-3">
            <input type="hidden" name="workspaceId" value={overview.workspaceId} />
            <Field label={t.fields.email} name="email" type="email" required />
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{strings.role}</span>
              <select name="role" defaultValue="member" className="w-full rounded-md border border-input bg-background p-2 text-base">
                {roles.map((role) => (
                  <option key={role} value={role}>{strings.roles[role]}</option>
                ))}
              </select>
            </label>
            {overview.projects.length > 0 && (
              <fieldset className="space-y-1 text-sm">
                <legend className="font-medium">{strings.projects}</legend>
                {overview.projects.map((project) => (
                  <label key={project.id} className="flex items-center gap-2">
                    <input type="checkbox" name="projectIds" value={project.id} />
                    {project.identifier}: {project.name}
                  </label>
                ))}
              </fieldset>
            )}
            <button className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm shadow-primary/30 transition-colors hover:bg-primary/85">{strings.submit}</button>
          </form>
        </section>
      )}

      <section className="panel space-y-2 p-5">
        <h2 className="text-base font-semibold">{strings.listTitle}</h2>
        <ul className="divide-y overflow-hidden rounded-lg border bg-background/40 text-sm">
          {overview.members.map((member) => (
            <li key={member.user_id} className="flex flex-wrap justify-between gap-2 p-2">
              <span>{member.profiles?.full_name || member.profiles?.email}</span>
              <span className="text-muted-foreground">{member.profiles?.email} · {strings.roles[member.role]}</span>
            </li>
          ))}
        </ul>
      </section>

      {overview.invitations.length > 0 && (
        <section className="panel space-y-2 p-5">
          <h2 className="text-base font-semibold">{strings.invitesTitle}</h2>
          <ul className="divide-y overflow-hidden rounded-lg border bg-background/40 text-sm">
            {overview.invitations.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap justify-between gap-2 p-2">
                <span>{invitation.email}</span>
                <span className="text-muted-foreground">
                  {strings.roles[invitation.role]} ·{" "}
                  {invitation.accepted_at
                    ? strings.sentAt(dateFormat.format(new Date(invitation.accepted_at)))
                    : strings.pending}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
