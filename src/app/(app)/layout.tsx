import { FolderKanban, ListTodo, LogOut, Mail, Plug, ScrollText, ShieldCheck, UserRound, Users, UsersRound } from "lucide-react";
import Link from "next/link";
import { AppShell, SidebarLink } from "@/components/app/app-shell";
import { KanbanLogo } from "@/components/app/kanban-logo";
import { ProjectMark } from "@/components/app/project-mark";
import { GlobalSearch } from "@/components/app/global-search";
import { KeyboardShortcuts } from "@/components/app/keyboard-shortcuts";
import { NotificationBell, NotificationsRealtime } from "@/components/app/notification-bell";
import { QueryProvider } from "@/components/app/query-provider";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { t } from "@/lib/strings-pt";
import { sourceCodeUrl, UPSTREAM_SOURCE_CODE_URL } from "@/lib/source-code";
import { getSession } from "@/server/session";
import { initials } from "@/lib/people";
import { logoutAction } from "./actions";

const navIcon = "size-4 shrink-0 text-muted-foreground";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { db, user, workspaceId, workspaceRole } = await getSession();
  const { data: profile } = await db.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const myName = profile?.full_name?.trim() || null;
  const { data: projects } = workspaceId
    ? await db
        .from("projects")
        .select("id, name, identifier, color, logo_path")
        .eq("workspace_id", workspaceId)
        .is("archived_at", null)
        .order("name")
    : { data: [] };

  return (
    <QueryProvider>
      <NotificationsRealtime userId={user.id} />
      <AppShell
        mobileHeader={<NotificationBell userId={user.id} className="ml-auto" align="right" />}
        sidebar={
          <>
            <div className="flex items-center gap-1">
              <Link href="/my-tasks" prefetch={false} aria-label={t.app.name} className="min-w-0 flex-1 rounded-md px-1.5 py-1 hover:bg-sidebar-accent">
                <KanbanLogo />
              </Link>
              <NotificationBell userId={user.id} className="hidden md:block" />
            </div>
            {workspaceId && <GlobalSearch workspaceId={workspaceId} projects={projects ?? []} />}
            <nav className="mt-3 flex flex-1 flex-col gap-0.5 overflow-y-auto text-sm">
              <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">{t.nav.sectionWork}</p>
              <SidebarLink href="/my-tasks" exact><ListTodo className={navIcon} aria-hidden />{t.nav.myTasks}</SidebarLink>
              <SidebarLink href="/team" exact><Users className={navIcon} aria-hidden />{t.nav.team}</SidebarLink>
              <SidebarLink href="/projects" exact><FolderKanban className={navIcon} aria-hidden />{t.nav.projects}</SidebarLink>
              <p className="mt-4 px-2 pb-1 text-xs font-medium text-muted-foreground">{t.nav.sectionSettings}</p>
              <SidebarLink href="/settings/profile" exact><UserRound className={navIcon} aria-hidden />{t.nav.profile}</SidebarLink>
              <SidebarLink href="/settings/members" exact><UsersRound className={navIcon} aria-hidden />{t.nav.members}</SidebarLink>
              <SidebarLink href="/settings/connections" exact><Plug className={navIcon} aria-hidden />{t.nav.connections}</SidebarLink>
              <SidebarLink href="/settings/notifications" exact><Mail className={navIcon} aria-hidden />{t.nav.notificationSettings}</SidebarLink>
              <SidebarLink href="/settings/security" exact><ShieldCheck className={navIcon} aria-hidden />{t.nav.security}</SidebarLink>
              {(workspaceRole === "owner" || workspaceRole === "admin") && (
                <SidebarLink href="/settings/email-log" exact><ScrollText className={navIcon} aria-hidden />{t.nav.emailLog}</SidebarLink>
              )}
              <p className="mt-4 px-2 pb-1 text-xs font-medium text-muted-foreground">{t.nav.sectionProjects}</p>
              {projects?.length ? (
                projects.map((project) => (
                  <SidebarLink key={project.id} href={`/p/${project.identifier}/tasks`} match={`/p/${project.identifier}`}>
                    <span className="flex size-4 shrink-0 items-center justify-center">
                      <ProjectMark color={project.color} logoPath={project.logo_path} />
                    </span>
                    <span className="truncate">{project.name}</span>
                    <span aria-hidden className="ml-auto font-mono text-[10px] text-muted-foreground">{project.identifier}</span>
                  </SidebarLink>
                ))
              ) : (
                <p className="px-2 text-xs text-muted-foreground">{t.nav.noProjects}</p>
              )}
            </nav>
            <div className="mt-3 flex items-center gap-1 border-t pt-3 text-xs">
              <Link
                href="/settings/profile"
                prefetch={false}
                aria-label={t.profile.footerLabel}
                title={user.email ?? undefined}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 hover:bg-sidebar-accent"
              >
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[10px] font-semibold text-primary">
                  {initials(myName ?? user.email ?? "?")}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-foreground">{myName ?? user.email}</span>
                  {myName && <span className="block truncate text-[10px] text-muted-foreground">{user.email}</span>}
                </span>
              </Link>
              <KeyboardShortcuts />
              <ThemeToggle />
              <form action={logoutAction}>
                <button
                  aria-label={t.logout.submit}
                  title={t.logout.submit}
                  className="flex size-8 items-center justify-center rounded-md hover:bg-sidebar-accent"
                >
                  <LogOut className="size-4" aria-hidden />
                </button>
              </form>
            </div>
            <p className="mt-2 self-start px-1.5 text-[10px] text-muted-foreground">
              <a
                href={UPSTREAM_SOURCE_CODE_URL}
                target="_blank"
                rel="noreferrer"
                title={t.app.madeByTitle}
                className="rounded hover:text-foreground hover:underline"
              >
                {t.app.madeBy}
              </a>
              <span aria-hidden> · </span>
              <a
                href={sourceCodeUrl()}
                target="_blank"
                rel="noreferrer"
                title={t.app.sourceCodeTitle}
                className="rounded hover:text-foreground hover:underline"
              >
                {t.app.sourceCode}
              </a>
            </p>
          </>
        }
      >
        {!myName && (
          <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-primary/30 bg-brand-soft px-4 py-2 text-sm">
            <UserRound className="size-4 text-primary" aria-hidden />
            <span className="font-medium">{t.profile.missingTitle}</span>
            <span className="text-muted-foreground">{t.profile.missingText}</span>
            <Link
              href="/settings/profile"
              prefetch={false}
              className="ml-auto rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/85"
            >
              {t.profile.missingAction}
            </Link>
          </div>
        )}
        {children}
      </AppShell>
    </QueryProvider>
  );
}
