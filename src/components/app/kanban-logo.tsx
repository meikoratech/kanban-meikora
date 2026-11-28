import { t } from "@/lib/strings-pt";
import { cn } from "@/lib/utils";

/**
 * Logo do Kanban Meikora: tres colunas de cards formando um M, em vermelhos sobre
 * vinho. O mesmo desenho de src/app/icon.svg, sem gradiente para nao repetir ids.
 */
export function KanbanMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={cn("size-7 shrink-0", className)}>
      <rect width="512" height="512" rx="116" fill="#2a0810" />
      <rect x="1.5" y="1.5" width="509" height="509" rx="114.5" fill="none" stroke="#fff" strokeOpacity=".12" strokeWidth="3" />
      <rect x="96" y="112" width="88" height="84" rx="22" fill="#ff5a5f" />
      <rect x="96" y="212" width="88" height="84" rx="22" fill="#ff5a5f" opacity=".72" />
      <rect x="96" y="312" width="88" height="88" rx="22" fill="#ff5a5f" opacity=".45" />
      <rect x="212" y="212" width="88" height="84" rx="22" fill="#ffb3b5" />
      <rect x="212" y="312" width="88" height="88" rx="22" fill="#ffb3b5" opacity=".6" />
      <rect x="328" y="112" width="88" height="84" rx="22" fill="#e11d48" />
      <rect x="328" y="212" width="88" height="84" rx="22" fill="#e11d48" opacity=".72" />
      <rect x="328" y="312" width="88" height="88" rx="22" fill="#e11d48" opacity=".45" />
    </svg>
  );
}

/** Logo com o nome. `stacked` para a tela de login, centralizada. */
export function KanbanLogo({ stacked, className }: { stacked?: boolean; className?: string }) {
  if (stacked) {
    return (
      <div className={cn("flex flex-col items-center gap-3 text-center", className)}>
        <KanbanMark className="size-14 drop-shadow-[0_8px_24px_rgba(225,29,72,0.35)]" />
        <div>
          <p className="text-lg font-semibold tracking-tight">{t.app.name}</p>
          <p className="text-sm text-muted-foreground">{t.app.description}</p>
        </div>
      </div>
    );
  }
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <KanbanMark />
      <span className="truncate text-sm font-semibold tracking-tight">{t.app.name}</span>
    </span>
  );
}
