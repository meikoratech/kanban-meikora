import { ScrollText } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import Link from "next/link";
import { ErrorMessage } from "@/components/forms/field";
import { t } from "@/lib/strings-pt";
import { cn } from "@/lib/utils";
import { listEmailEvents } from "@/server/services/email-events";
import { listEmailLog } from "@/server/services/email-log";
import { getSession } from "@/server/session";

const strings = t.emailLog;
const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});
const time = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short", timeZone: "America/Sao_Paulo" });

const statusStyle: Record<string, string> = {
  sent: "text-green-700 dark:text-green-400",
  failed: "text-destructive",
  skipped: "text-muted-foreground",
};

export default async function EmailLogPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter: rawFilter } = await searchParams;
  const filter = rawFilter === "all" ? "all" : "problems";
  const { db, workspaceRole } = await getSession();
  const isAdmin = workspaceRole === "owner" || workspaceRole === "admin";
  const [log, events] = await Promise.all([listEmailLog(db, { filter }), listEmailEvents(db)]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-6">
      <PageHeader icon={ScrollText} title={strings.title} description={isAdmin ? strings.introAdmin : strings.introMember} />

      <nav className="flex gap-1 text-sm">
        {(["problems", "all"] as const).map((option) => (
          <Link
            key={option}
            href={option === "all" ? "/settings/email-log?filter=all" : "/settings/email-log"}
            prefetch={false}
            aria-current={filter === option ? "page" : undefined}
            className={cn("rounded-md border px-3 py-1.5", filter === option ? "bg-muted font-medium" : "hover:bg-muted")}
          >
            {strings.filters[option]}
          </Link>
        ))}
      </nav>

      {!log.ok && <ErrorMessage>{strings.loadError}</ErrorMessage>}
      {log.ok && log.data.length === 0 && <p className="text-sm text-muted-foreground">{strings.empty}</p>}
      {log.ok && log.data.length > 0 && (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="p-2 font-medium">{strings.columns.date}</th>
                <th className="p-2 font-medium">{strings.columns.to}</th>
                <th className="p-2 font-medium">{strings.columns.type}</th>
                <th className="p-2 font-medium">{strings.columns.task}</th>
                <th className="p-2 font-medium">{strings.columns.status}</th>
                <th className="p-2 text-right font-medium">{strings.columns.attempts}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {log.data.map((entry) => {
                const exhausted = entry.status === "failed" && entry.attempts >= 5;
                return (
                  <tr key={entry.id} className="align-top">
                    <td className="whitespace-nowrap p-2">{dateTime.format(new Date(entry.createdAt))}</td>
                    <td className="p-2">{entry.toEmail}</td>
                    <td className="whitespace-nowrap p-2">{strings.templates[entry.template] ?? entry.template}</td>
                    <td className="p-2">
                      {entry.identifier ? (
                        <span>
                          <span className="font-mono text-xs">{entry.identifier}</span> {entry.title}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="p-2">
                      <span className={cn("font-medium", statusStyle[entry.status])}>
                        {strings.statuses[entry.status] ?? entry.status}
                      </span>
                      {exhausted && <span className="block text-xs text-destructive">{strings.exhausted}</span>}
                      {entry.status === "failed" && !exhausted && (
                        <span className="block text-xs text-muted-foreground">
                          {strings.nextAttempt(time.format(new Date(entry.nextAttemptAt)))}
                        </span>
                      )}
                      {entry.lastError && (
                        <span className="block max-w-xs break-words text-xs text-muted-foreground">
                          {strings.columns.error}: {entry.lastError}
                        </span>
                      )}
                    </td>
                    <td className="p-2 text-right">{entry.attempts}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <section className="panel space-y-2 p-5">
        <h2 className="text-base font-semibold">{strings.delivery.title}</h2>
        <p className="text-sm text-muted-foreground">{strings.delivery.intro}</p>
        {!events.ok && <ErrorMessage>{strings.delivery.loadError}</ErrorMessage>}
        {events.ok && events.data.length === 0 && <p className="text-sm text-muted-foreground">{strings.delivery.empty}</p>}
        {events.ok && events.data.length > 0 && (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="p-2 font-medium">{strings.delivery.columns.date}</th>
                  <th className="p-2 font-medium">{strings.delivery.columns.to}</th>
                  <th className="p-2 font-medium">{strings.delivery.columns.event}</th>
                  <th className="p-2 font-medium">{strings.delivery.columns.type}</th>
                  <th className="p-2 font-medium">{strings.delivery.columns.detail}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {events.data.map((event) => (
                  <tr key={event.id} className="align-top">
                    <td className="whitespace-nowrap p-2">{dateTime.format(new Date(event.occurredAt))}</td>
                    <td className="p-2">{event.toEmail}</td>
                    <td className="whitespace-nowrap p-2 font-medium text-destructive">
                      {strings.delivery.types[event.type] ?? event.type}
                    </td>
                    <td className="whitespace-nowrap p-2">
                      {event.template ? (strings.templates[event.template] ?? event.template) : strings.delivery.authEmail}
                    </td>
                    <td className="p-2 text-xs text-muted-foreground">{event.detail ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
