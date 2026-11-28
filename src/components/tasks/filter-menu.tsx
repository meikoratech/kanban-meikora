"use client";

import { Popover } from "@base-ui/react/popover";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export const menuButtonClass =
  "flex h-7 items-center gap-1 rounded-md border px-2 text-xs hover:bg-muted data-[popup-open]:bg-muted";

/** Botao com um painel que fecha ao clicar fora. */
export function FilterMenu({
  label,
  count,
  children,
}: {
  label: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger className={cn(menuButtonClass, count ? "border-foreground/40 font-medium" : "text-muted-foreground")}>
        {label}
        {Boolean(count) && <span className="rounded bg-accent px-1 tabular-nums">{count}</span>}
        <ChevronDown className="size-3" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={4} align="start" className="z-40">
          <Popover.Popup
            aria-label={label}
            className="max-h-[60dvh] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-lg outline-none"
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function MenuHeading({ children }: { children: React.ReactNode }) {
  return <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground first:pt-1">{children}</p>;
}

export function MenuOption({
  selected,
  onToggle,
  color,
  role = "menuitemcheckbox",
  children,
}: {
  selected: boolean;
  onToggle: () => void;
  color?: string | null;
  role?: "menuitemcheckbox" | "menuitemradio";
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      onClick={onToggle}
      className="flex min-h-8 w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-muted"
    >
      <span
        aria-hidden
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded border",
          role === "menuitemradio" && "rounded-full",
          selected && "border-foreground bg-foreground text-background",
        )}
      >
        {selected && <Check className="size-3" />}
      </span>
      {color && <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}
