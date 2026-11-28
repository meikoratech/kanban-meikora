"use client";

import { Search } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { t } from "@/lib/strings-pt";

// O cmdk so baixa na primeira vez que a busca abre.
const CommandPalette = dynamic(() => import("./command-palette").then((module) => module.CommandPalette), {
  ssr: false,
});

export type SearchProject = { id: string; name: string; identifier: string };

export function GlobalSearch({ workspaceId, projects }: { workspaceId: string; projects: SearchProject[] }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setLoaded(true);
      setOpen((value) => !value);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button
        onClick={() => {
          setLoaded(true);
          setOpen(true);
        }}
        className="mt-3 flex h-8 items-center gap-2 rounded-md border bg-background px-2 text-xs text-muted-foreground hover:bg-muted"
      >
        <Search className="size-3.5" aria-hidden />
        <span className="flex-1 text-left">{t.nav.search}</span>
        <kbd className="font-sans text-[10px]">{t.search.shortcut}</kbd>
      </button>
      {loaded && <CommandPalette open={open} onOpenChange={setOpen} workspaceId={workspaceId} projects={projects} />}
    </>
  );
}
