import {
  CalendarDays,
  ChevronDown,
  ChevronsUp,
  ChevronUp,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleX,
  Equal,
  Minus,
  type LucideIcon,
} from "lucide-react";
import { ProjectMark } from "@/components/app/project-mark";
import { daysUntil, formatDueDate } from "@/lib/dates";
import { t } from "@/lib/strings-pt";
import type { StateGroup } from "@/lib/tasks/filters";
import { cn } from "@/lib/utils";
import type { Database } from "@/types/database";

/**
 * Etiquetas que explicam a task sem abrir o detalhe: prioridade com nome,
 * estado com a cor do projeto, projeto e prazo relativo ("Hoje", "Amanhã").
 */

export type Priority = Database["public"]["Enums"]["task_priority"];

const priorityStyles: Record<Priority, { icon: LucideIcon; text: string; pill: string }> = {
  none: { icon: Minus, text: "text-muted-foreground/60", pill: "border-border text-muted-foreground" },
  low: {
    icon: ChevronDown,
    text: "text-sky-600 dark:text-sky-400",
    pill: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  medium: {
    icon: Equal,
    text: "text-amber-600 dark:text-amber-400",
    pill: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  high: {
    icon: ChevronUp,
    text: "text-orange-600 dark:text-orange-400",
    pill: "border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300",
  },
  urgent: {
    icon: ChevronsUp,
    text: "text-red-600 dark:text-red-400",
    pill: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
  },
};

const pill = "inline-flex max-w-full shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-4";

/** Só o ícone, com o nome da prioridade no leitor de tela e ao passar o mouse. */
export function PriorityIcon({ priority }: { priority: Priority }) {
  const { icon: Icon, text } = priorityStyles[priority];
  const label = t.tasks.badges.priority(t.tasks.priorities[priority]);
  return (
    <span title={label} className="inline-flex shrink-0">
      <Icon className={cn("size-4", text)} role="img" aria-label={label} />
    </span>
  );
}

/** Ícone e nome. "Sem prioridade" some, para não poluir a lista. */
export function PriorityBadge({ priority, showNone }: { priority: Priority; showNone?: boolean }) {
  if (priority === "none" && !showNone) return null;
  const { icon: Icon, pill: colors } = priorityStyles[priority];
  const name = t.tasks.priorities[priority];
  return (
    <span title={t.tasks.badges.priority(name)} className={cn(pill, colors)}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">{t.tasks.badges.priority(name)}</span>
      <span aria-hidden>{name}</span>
    </span>
  );
}

const stateIcons: Record<StateGroup, LucideIcon> = {
  backlog: CircleDashed,
  unstarted: Circle,
  started: CircleDot,
  completed: CircleCheck,
  cancelled: CircleX,
};

/** Estado com ícone do grupo (backlog, a fazer, em andamento...) e a cor configurada. */
export function StateBadge({ name, group, color }: { name: string; group: StateGroup; color: string | null }) {
  const Icon = stateIcons[group] ?? Circle;
  return (
    <span
      title={t.tasks.badges.state(name)}
      className={cn(pill, "border-border bg-muted/40 text-foreground/90")}
    >
      <Icon className="size-3.5 shrink-0" style={{ color: color ?? undefined }} aria-hidden />
      <span className="sr-only">{t.tasks.badges.state(name)}</span>
      <span aria-hidden className="whitespace-nowrap">{name}</span>
    </span>
  );
}

/** Nome do projeto com a cor dele, a mesma da barra lateral. */
export function ProjectBadge({ name, color, logoPath }: { name: string; color: string | null; logoPath?: string | null }) {
  return (
    <span title={t.tasks.badges.project(name)} className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <ProjectMark color={color} logoPath={logoPath} />
      <span className="sr-only">{t.tasks.badges.project(name)}</span>
      <span aria-hidden className="truncate">{name}</span>
    </span>
  );
}

/** "Hoje", "Amanhã", "Ontem" ou a data. Vermelho se atrasada, âmbar se vence hoje. */
export function DueBadge({ date, today, open }: { date: string; today: string; open: boolean }) {
  const days = daysUntil(date, today);
  const strings = t.tasks.badges;
  const text = days === 0 ? strings.today : days === 1 ? strings.tomorrow : days === -1 ? strings.yesterday : formatDueDate(date);
  const overdue = open && days < 0;
  const label = overdue ? strings.overdue(formatDueDate(date)) : strings.due(text);
  return (
    <span
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground",
        overdue && "font-medium text-destructive",
        open && days === 0 && "font-medium text-amber-600 dark:text-amber-400",
      )}
    >
      <CalendarDays className="size-3.5" aria-hidden />
      <span className="sr-only">{label}</span>
      <span aria-hidden>{text}</span>
    </span>
  );
}
