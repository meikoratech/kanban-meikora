"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { t } from "@/lib/strings-pt";

const strings = t.errorPage;

/** Erro numa tela do app: o menu continua, e "Tentar de novo" refaz so esta parte. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="m-auto flex max-w-md flex-col items-center gap-3 p-6 text-center">
      <TriangleAlert className="size-8 text-destructive" aria-hidden />
      <h1 className="text-xl font-semibold">{strings.title}</h1>
      <p className="text-sm text-muted-foreground">{strings.description}</p>
      <div className="flex flex-wrap justify-center gap-2 text-sm">
        <button onClick={reset} className="rounded-md bg-primary px-3 py-1.5 text-primary-foreground hover:bg-primary/80">
          {strings.retry}
        </button>
        <Link href="/my-tasks" prefetch={false} className="rounded-md border px-3 py-1.5 hover:bg-muted">
          {strings.home}
        </Link>
      </div>
      {error.digest && <p className="font-mono text-xs text-muted-foreground">{strings.code(error.digest)}</p>}
    </div>
  );
}
