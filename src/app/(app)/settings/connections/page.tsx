import { Plug } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { ErrorMessage, SuccessMessage } from "@/components/forms/field";
import { t } from "@/lib/strings-pt";
import { listConnections } from "@/server/services/connections";
import { getSession } from "@/server/session";
import { revokeConnectionAction } from "./actions";

const strings = t.connections;
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

function Steps({ title, steps }: { title: string; steps: readonly string[] }) {
  return (
    <div className="space-y-1">
      <h3 className="text-sm font-medium">{title}</h3>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
  );
}

export default async function ConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const { error, success } = await searchParams;
  const { db } = await getSession();
  const connections = await listConnections(db);
  const url = `${process.env.APP_URL}/api/mcp`;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 md:p-6">
      <PageHeader icon={Plug} title={strings.title} description={strings.intro} />
      {error === "revoke" && <ErrorMessage>{strings.revokeError}</ErrorMessage>}
      {success === "revoked" && <SuccessMessage>{strings.revoked}</SuccessMessage>}

      <section className="panel space-y-2 p-5">
        <h2 className="text-base font-semibold">{strings.connectedTitle}</h2>
        {!connections.ok && <ErrorMessage>{strings.loadError}</ErrorMessage>}
        {connections.ok && connections.data.length === 0 && (
          <p className="text-sm text-muted-foreground">{strings.none}</p>
        )}
        {connections.ok && connections.data.length > 0 && (
          <ul className="divide-y rounded-md border">
            {connections.data.map((connection) => (
              <li key={connection.clientId} className="flex items-center justify-between gap-3 p-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{connection.name || strings.unknownApp}</p>
                  <p className="text-xs text-muted-foreground">
                    {strings.grantedAt(dateFormat.format(new Date(connection.grantedAt)))}
                  </p>
                </div>
                <form action={revokeConnectionAction}>
                  <input type="hidden" name="clientId" value={connection.clientId} />
                  <button className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted">{strings.revoke}</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel space-y-3 p-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">{strings.urlTitle}</h2>
          <code className="block overflow-x-auto rounded-md bg-muted p-2 text-sm">{url}</code>
        </div>
        <Steps title={strings.claudeTitle} steps={strings.claudeSteps} />
        <Steps title={strings.codeTitle} steps={strings.codeSteps} />
        <code className="block overflow-x-auto rounded-md bg-muted p-2 text-sm">
          claude mcp add --transport http kanban-meikora {url}
        </code>
      </section>

      <section className="panel space-y-1 p-5">
        <h2 className="text-base font-semibold">{strings.tryTitle}</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {strings.tryExamples.map((example) => (
            <li key={example}>{example}</li>
          ))}
        </ul>
        <p className="pt-2 text-sm text-muted-foreground">{strings.limits}</p>
      </section>
    </div>
  );
}
