"use client";

import { t } from "@/lib/strings-pt";
import "./globals.css";

const strings = t.errorPage;

/** Ultima rede: erro no layout raiz. Precisa do proprio html e body. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="pt-BR">
      <body className="flex min-h-dvh items-center justify-center p-6 font-sans">
        <main className="max-w-md space-y-3 text-center">
          <h1 className="text-xl font-semibold">{strings.title}</h1>
          <p className="text-sm text-muted-foreground">{strings.description}</p>
          <div className="flex justify-center gap-2 text-sm">
            <button onClick={reset} className="rounded-md bg-primary px-3 py-1.5 text-primary-foreground">
              {strings.retry}
            </button>
            <a href="/my-tasks" className="rounded-md border px-3 py-1.5">{strings.home}</a>
          </div>
          {error.digest && <p className="font-mono text-xs text-muted-foreground">{strings.code(error.digest)}</p>}
        </main>
      </body>
    </html>
  );
}
