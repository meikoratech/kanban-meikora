"use client";

import { Keyboard, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { t } from "@/lib/strings-pt";

const strings = t.shortcuts;

/** `g` e depois a letra: navega como no Gmail e no Linear. */
const GO_TO: Record<string, string> = { m: "/my-tasks", e: "/team", p: "/projects", s: "/settings/notifications" };

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("input, textarea, select, [contenteditable=true], [contenteditable='']"));
}

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      {keys.map((key, index) =>
        key === "then" ? (
          <span key={index} className="text-xs text-muted-foreground">{strings.then}</span>
        ) : (
          <kbd key={index} className="min-w-6 rounded border bg-muted px-1.5 py-0.5 text-center font-mono text-xs">
            {key}
          </kbd>
        ),
      )}
    </span>
  );
}

const GROUPS: { title: string; items: { keys: string[]; label: string }[] }[] = [
  {
    title: strings.groups.global,
    items: [
      { keys: ["Ctrl", "K"], label: strings.items.search },
      { keys: ["/"], label: strings.items.searchAlt },
      { keys: ["g", "then", "m"], label: strings.items.goMyTasks },
      { keys: ["g", "then", "e"], label: strings.items.goTeam },
      { keys: ["g", "then", "p"], label: strings.items.goProjects },
      { keys: ["g", "then", "s"], label: strings.items.goSettings },
      { keys: ["?"], label: strings.items.help },
    ],
  },
  { title: strings.groups.project, items: [{ keys: ["c"], label: strings.items.newTask }] },
  {
    title: strings.groups.task,
    items: [
      { keys: ["Esc"], label: strings.items.closeTask },
      { keys: ["Ctrl", "Enter"], label: strings.items.sendComment },
    ],
  },
];

/**
 * Atalhos globais e o painel de ajuda (`?`). O `/` abre a busca global pelo mesmo
 * evento do Ctrl+K. Nada dispara enquanto a pessoa digita em um campo.
 */
export function KeyboardShortcuts() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const pendingGo = useRef<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || isTyping(event.target)) return;
      if (document.querySelector("[role=dialog][aria-modal=true]") && event.key !== "?") return;

      if (pendingGo.current !== null) {
        window.clearTimeout(pendingGo.current);
        pendingGo.current = null;
        const path = GO_TO[event.key.toLowerCase()];
        if (path) {
          event.preventDefault();
          router.push(path);
        }
        return;
      }
      if (event.key === "?" || (event.code === "Slash" && event.shiftKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      } else if (event.key === "/") {
        event.preventDefault();
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
      } else if (event.key === "g") {
        pendingGo.current = window.setTimeout(() => (pendingGo.current = null), 1500);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label={strings.open}
        title={strings.open}
        className="hidden size-8 items-center justify-center rounded-md hover:bg-sidebar-accent md:flex"
      >
        <Keyboard className="size-4" aria-hidden />
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby="atalhos-titulo"
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border bg-background p-0 text-foreground shadow-lg backdrop:bg-black/40"
      >
        <div className="flex items-center justify-between border-b p-3">
          <h2 id="atalhos-titulo" className="font-semibold">{strings.title}</h2>
          <button
            onClick={() => setOpen(false)}
            aria-label={strings.close}
            className="flex size-8 items-center justify-center rounded-md hover:bg-muted"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="max-h-[70dvh] space-y-4 overflow-y-auto p-3">
          {GROUPS.map((group) => (
            <section key={group.title} className="space-y-1.5">
              <h3 className="text-xs font-medium text-muted-foreground">{group.title}</h3>
              <ul className="space-y-1.5">
                {group.items.map((item) => (
                  <li key={item.label} className="flex items-center justify-between gap-3 text-sm">
                    <span>{item.label}</span>
                    <Keys keys={item.keys} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </dialog>
    </>
  );
}
