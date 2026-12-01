import { KanbanLogo } from "@/components/app/kanban-logo";
import { sourceCodeUrl, UPSTREAM_SOURCE_CODE_URL } from "@/lib/source-code";
import { t } from "@/lib/strings-pt";

/** Login, convite e senha: cartao centralizado com a logo, sobre um brilho vermelho suave. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-backdrop relative flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <KanbanLogo stacked />
        <div className="space-y-4 rounded-2xl border bg-card/80 p-6 shadow-xl shadow-black/5 backdrop-blur-sm dark:shadow-black/40">
          {children}
        </div>
        <p className="text-center text-xs text-muted-foreground">
          <a href={UPSTREAM_SOURCE_CODE_URL} target="_blank" rel="noreferrer" title={t.app.madeByTitle} className="hover:text-foreground hover:underline">
            {t.app.madeBy}
          </a>
          <span aria-hidden> · </span>
          <a href={sourceCodeUrl()} target="_blank" rel="noreferrer" title={t.app.sourceCodeTitle} className="hover:text-foreground hover:underline">
            {t.app.sourceCode}
          </a>
        </p>
      </div>
    </main>
  );
}
