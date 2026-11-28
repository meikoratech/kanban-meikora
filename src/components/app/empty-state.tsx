import type { LucideIcon } from "lucide-react";

/** Tela vazia com o que fazer em seguida. A acao (link ou botao) vem como filho. */
export function EmptyState({
  icon: Icon,
  title,
  hint,
  children,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center">
      <Icon className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-medium">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>}
      {children && <div className="mt-2 flex flex-wrap justify-center gap-2 text-sm">{children}</div>}
    </div>
  );
}
