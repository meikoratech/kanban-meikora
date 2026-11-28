"use client";

import dynamic from "next/dynamic";
import { X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { timeAgo } from "@/lib/dates";
import type { PageVersion } from "@/lib/docs/queries";
import { t } from "@/lib/strings-pt";
import { cn } from "@/lib/utils";

const MarkdownView = dynamic(() => import("@/components/tasks/rich-text").then((module) => module.MarkdownView), {
  ssr: false,
});

const strings = t.docs;
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

/** Snapshots guardados pelo banco. Restaurar grava o texto como uma versao nova. */
export function PageHistory({
  versions,
  loading,
  canRestore,
  onRestore,
  onClose,
}: {
  versions: PageVersion[] | undefined;
  loading: boolean;
  canRestore: boolean;
  onRestore: (version: PageVersion) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const chosen = versions?.find((version) => version.id === selected) ?? versions?.[0];

  return (
    <section aria-label={strings.historyTitle} className="flex min-h-0 flex-col gap-3 border-t pt-3 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4">
      <header className="flex items-center gap-2">
        <h2 className="text-sm font-medium">{strings.historyTitle}</h2>
        <Button size="icon-xs" variant="ghost" className="ml-auto" aria-label={strings.historyClose} onClick={onClose}>
          <X aria-hidden />
        </Button>
      </header>
      {loading && <p className="text-xs text-muted-foreground">{t.common.loading}</p>}
      {!loading && (versions?.length ?? 0) === 0 && <p className="text-xs text-muted-foreground">{strings.historyEmpty}</p>}
      {versions && versions.length > 0 && (
        <>
          <ul className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
            {versions.map((version) => {
              const name = version.author?.full_name || version.author?.email || strings.someone;
              const active = chosen?.id === version.id;
              return (
                <li key={version.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelected(version.id)}
                    className={cn("flex w-full flex-col rounded px-2 py-1 text-left text-xs hover:bg-muted", active && "bg-accent")}
                  >
                    <span className="font-medium">
                      {strings.versionLabel(version.version)} · {dateFormat.format(new Date(version.created_at))}
                    </span>
                    <span className="text-muted-foreground">
                      {strings.versionBy(name, timeAgo(version.created_at), version.source === "mcp")}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {chosen && (
            <div className="flex min-h-0 flex-col gap-2">
              <p className="text-sm font-medium">{chosen.title}</p>
              <div className="max-h-[40dvh] overflow-y-auto rounded-md border p-2">
                <MarkdownView value={chosen.content_md} />
              </div>
              {canRestore && (
                <Button size="sm" variant="outline" onClick={() => onRestore(chosen)}>
                  {strings.restoreVersion}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
