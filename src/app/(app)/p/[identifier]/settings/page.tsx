import { ProjectLogoField } from "@/components/app/project-logo-field";
import { ArrowDown, ArrowUp } from "lucide-react";
import { notFound } from "next/navigation";
import { ErrorMessage, Field, SuccessMessage } from "@/components/forms/field";
import { t } from "@/lib/strings-pt";
import { listArchivedTasks, listLabels, listProjectPeople, listStates } from "@/lib/tasks/queries";
import { getProjectAccess } from "@/server/services/projects";
import { getProject, getSession } from "@/server/session";
import {
  addMemberAction,
  createLabelAction,
  createStateAction,
  deleteLabelAction,
  deleteStateAction,
  moveStateAction,
  removeMemberAction,
  restoreTaskAction,
  updateLabelAction,
  updateMemberAction,
  updateProjectAction,
  updateStateAction,
} from "./actions";

const strings = t.projectSettings;
const errors = t.common.errors;

const control = "rounded-md border border-input bg-background p-2 text-sm";
const primaryButton =
  "rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-sm shadow-primary/30 transition-colors hover:bg-primary/85";
const secondaryButton = "rounded-md border border-input px-3 py-2 text-sm hover:bg-muted";
const dangerButton = "rounded-md px-3 py-2 text-sm text-destructive hover:bg-destructive/10";
const iconButton =
  "flex size-8 items-center justify-center rounded-md border border-input hover:bg-muted disabled:opacity-40";

const projectRoles = ["admin", "member", "viewer"] as const;
const stateGroups = ["backlog", "unstarted", "started", "completed", "cancelled"] as const;

export default async function ProjectSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ identifier: string }>;
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const { identifier } = await params;
  const { error, success } = await searchParams;
  const project = await getProject(identifier);
  if (!project) notFound();

  const { db, user } = await getSession();
  const [access, people, states, labels, archived] = await Promise.all([
    getProjectAccess(db, project.workspace_id, project.id, user.id),
    listProjectPeople(db, project.workspace_id, project.id),
    listStates(db, project.id),
    listLabels(db, project.id),
    listArchivedTasks(db, project.id),
  ]);

  const id = project.identifier;
  const errorMessage = error && error in errors ? errors[error as keyof typeof errors] : null;
  const members = people.filter((person) => person.hasAccess);
  const candidates = people.filter((person) => !person.hasAccess);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-10 overflow-y-auto p-4 md:p-6">
      {errorMessage && <ErrorMessage>{errorMessage}</ErrorMessage>}
      {success && !errorMessage && <SuccessMessage>{strings.saved}</SuccessMessage>}
      {!access.isAdmin && <p className="rounded-md bg-muted p-3 text-sm">{strings.readOnly}</p>}

      {access.isAdmin && (
        <section id="geral" className="panel scroll-mt-4 space-y-3 p-5">
          <h2 className="text-base font-semibold">{strings.generalTitle}</h2>
          <ProjectLogoField projectId={project.id} color={project.color} logoPath={project.logo_path} />
          <form action={updateProjectAction.bind(null, id, project.id)} className="space-y-3">
            <Field label={t.common.name} name="name" defaultValue={project.name} required maxLength={100} />
            <Field
              label={t.projects.identifier}
              name="identifier"
              defaultValue={project.identifier}
              required
              pattern="[A-Za-z][A-Za-z0-9]{1,9}"
              maxLength={10}
              hint={strings.identifierWarning}
              className="uppercase"
            />
            <Field label={t.common.description} name="description" defaultValue={project.description ?? ""} maxLength={2000} />
            <Field label={t.common.color} name="color" type="color" defaultValue={project.color ?? "#6b7280"} className="h-10 p-1" />
            <button className={primaryButton}>{t.common.save}</button>
          </form>
        </section>
      )}

      <section id="membros" className="panel scroll-mt-4 space-y-3 p-5">
        <div>
          <h2 className="text-base font-semibold">{strings.membersTitle}</h2>
          <p className="text-sm text-muted-foreground">{strings.membersHint}</p>
        </div>
        <ul className="divide-y overflow-hidden rounded-lg border bg-background/40 text-sm">
          {members.map((person) => (
            <li key={person.userId} className="flex flex-wrap items-center gap-2 p-2">
              {/* No celular, o nome ocupa a linha toda e os controles descem. */}
              <span className="min-w-0 basis-full sm:basis-auto sm:flex-1">
                <span className="block truncate">{person.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{person.email}</span>
              </span>
              {person.isWorkspaceAdmin ? (
                <span className="text-xs text-muted-foreground">{strings.workspaceAdmin}</span>
              ) : access.isAdmin ? (
                <>
                  <form action={updateMemberAction.bind(null, id, project.id, person.userId)} className="flex gap-2">
                    <select name="role" defaultValue={person.projectRole ?? "member"} aria-label={strings.role} className={control}>
                      {projectRoles.map((role) => (
                        <option key={role} value={role}>{strings.roles[role]}</option>
                      ))}
                    </select>
                    <button className={secondaryButton}>{t.common.save}</button>
                  </form>
                  <form action={removeMemberAction.bind(null, id, project.id, person.userId)}>
                    <button className={dangerButton}>{t.common.remove}</button>
                  </form>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {person.projectRole && strings.roles[person.projectRole]}
                </span>
              )}
            </li>
          ))}
        </ul>
        {access.isAdmin &&
          (candidates.length > 0 ? (
            <form action={addMemberAction.bind(null, id, project.id)} className="flex flex-wrap items-end gap-2">
              <label className="space-y-1 text-sm">
                <span className="block font-medium">{strings.person}</span>
                <select name="userId" required className={control}>
                  {candidates.map((person) => (
                    <option key={person.userId} value={person.userId}>{person.name}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="block font-medium">{strings.role}</span>
                <select name="role" defaultValue="member" className={control}>
                  {projectRoles.map((role) => (
                    <option key={role} value={role}>{strings.roles[role]}</option>
                  ))}
                </select>
              </label>
              <button className={primaryButton}>{strings.addMember}</button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">{strings.everyoneIn}</p>
          ))}
      </section>

      <section id="estados" className="panel scroll-mt-4 space-y-3 p-5">
        <div>
          <h2 className="text-base font-semibold">{strings.statesTitle}</h2>
          <p className="text-sm text-muted-foreground">{strings.statesHint}</p>
        </div>
        <ul className="divide-y overflow-hidden rounded-lg border bg-background/40 text-sm">
          {states.map((state, index) => (
            <li key={state.id} className="space-y-2 p-2">
              {access.isAdmin ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={moveStateAction.bind(null, id, state.id, "up")}>
                      <button aria-label={t.common.moveUp} disabled={index === 0} className={iconButton}>
                        <ArrowUp className="size-4" aria-hidden />
                      </button>
                    </form>
                    <form action={moveStateAction.bind(null, id, state.id, "down")}>
                      <button aria-label={t.common.moveDown} disabled={index === states.length - 1} className={iconButton}>
                        <ArrowDown className="size-4" aria-hidden />
                      </button>
                    </form>
                    <form action={updateStateAction.bind(null, id, state.id)} className="flex flex-1 flex-wrap items-center gap-2">
                      <input
                        type="color"
                        name="color"
                        defaultValue={state.color ?? "#9ca3af"}
                        aria-label={t.common.color}
                        className="size-8 rounded-md border border-input bg-background"
                      />
                      <input
                        name="name"
                        defaultValue={state.name}
                        required
                        maxLength={100}
                        aria-label={t.common.name}
                        className={`${control} min-w-32 flex-1`}
                      />
                      <select name="group" defaultValue={state.group} aria-label={strings.group} className={control}>
                        {stateGroups.map((group) => (
                          <option key={group} value={group}>{strings.groups[group]}</option>
                        ))}
                      </select>
                      <label className="flex items-center gap-1 text-xs">
                        <input
                          type="checkbox"
                          name="isDefault"
                          defaultChecked={state.is_default}
                          disabled={state.is_default}
                        />
                        {strings.isDefault}
                      </label>
                      <button className={secondaryButton}>{t.common.save}</button>
                    </form>
                  </div>
                  {!state.is_default && states.length > 1 && (
                    <details className="text-xs">
                      <summary className="cursor-pointer text-muted-foreground">{strings.deleteState}</summary>
                      <form action={deleteStateAction.bind(null, id, state.id)} className="mt-2 flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-2">
                          {strings.moveTasksTo}
                          <select name="moveToStateId" className={control}>
                            {states
                              .filter((other) => other.id !== state.id)
                              .map((other) => (
                                <option key={other.id} value={other.id}>{other.name}</option>
                              ))}
                          </select>
                        </label>
                        <button className={dangerButton}>{t.common.delete}</button>
                      </form>
                    </details>
                  )}
                </>
              ) : (
                <span className="flex items-center gap-2">
                  <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: state.color ?? undefined }} />
                  {state.name}
                  <span className="text-xs text-muted-foreground">{strings.groups[state.group]}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
        {access.isAdmin && (
          <form action={createStateAction.bind(null, id, project.id)} className="flex flex-wrap items-center gap-2">
            <input type="color" name="color" defaultValue="#6b7280" aria-label={t.common.color} className="size-9 rounded-md border border-input bg-background" />
            <input name="name" required maxLength={100} placeholder={t.common.name} aria-label={t.common.name} className={`${control} min-w-32 flex-1`} />
            <select name="group" defaultValue="started" aria-label={strings.group} className={control}>
              {stateGroups.map((group) => (
                <option key={group} value={group}>{strings.groups[group]}</option>
              ))}
            </select>
            <button className={primaryButton}>{strings.addState}</button>
          </form>
        )}
      </section>

      <section id="labels" className="panel scroll-mt-4 space-y-3 p-5">
        <h2 className="text-base font-semibold">{strings.labelsTitle}</h2>
        {labels.length > 0 ? (
          <ul className="divide-y overflow-hidden rounded-lg border bg-background/40 text-sm">
            {labels.map((label) => (
              <li key={label.id} className="flex flex-wrap items-center gap-2 p-2">
                {access.isAdmin ? (
                  <>
                    <form action={updateLabelAction.bind(null, id, label.id)} className="flex flex-1 flex-wrap items-center gap-2">
                      <input type="color" name="color" defaultValue={label.color ?? "#6b7280"} aria-label={t.common.color} className="size-8 rounded-md border border-input bg-background" />
                      <input name="name" defaultValue={label.name} required maxLength={100} aria-label={t.common.name} className={`${control} min-w-32 flex-1`} />
                      <button className={secondaryButton}>{t.common.save}</button>
                    </form>
                    <form action={deleteLabelAction.bind(null, id, label.id)}>
                      <button className={dangerButton}>{t.common.delete}</button>
                    </form>
                  </>
                ) : (
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: label.color ?? undefined }} />
                    {label.name}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{strings.noLabels}</p>
        )}
        {access.isAdmin && (
          <form action={createLabelAction.bind(null, id, project.id)} className="flex flex-wrap items-center gap-2">
            <input type="color" name="color" defaultValue="#6b7280" aria-label={t.common.color} className="size-9 rounded-md border border-input bg-background" />
            <input name="name" required maxLength={100} placeholder={t.common.name} aria-label={t.common.name} className={`${control} min-w-32 flex-1`} />
            <button className={primaryButton}>{strings.addLabel}</button>
          </form>
        )}
      </section>

      <section id="arquivadas" className="panel scroll-mt-4 space-y-3 p-5">
        <h2 className="text-base font-semibold">{strings.archivedTitle}</h2>
        {archived.length > 0 ? (
          <ul className="divide-y overflow-hidden rounded-lg border bg-background/40 text-sm">
            {archived.map((task) => (
              <li key={task.id} className="flex items-center gap-2 p-2">
                <span className="font-mono text-xs text-muted-foreground">{id}-{task.sequence_id}</span>
                <span className="min-w-0 flex-1 truncate">{task.title}</span>
                {access.canWrite && (
                  <form action={restoreTaskAction.bind(null, id, task.id)}>
                    <button className={secondaryButton}>{strings.restore}</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{strings.noArchived}</p>
        )}
      </section>
    </div>
  );
}
