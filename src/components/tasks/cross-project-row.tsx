import Link from "next/link";
import { ProjectMark } from "@/components/app/project-mark";
import { isOpenGroup } from "@/lib/tasks/filters";
import { t } from "@/lib/strings-pt";
import type { CrossProjectTask } from "@/lib/tasks/queries";
import { cn } from "@/lib/utils";
import { DueBadge, PriorityBadge, PriorityIcon, ProjectBadge, StateBadge } from "./task-badges";

/** Task fora da tela do projeto. O link leva ao painel dela no board. */
export function CrossProjectRow({ task, today, compact }: { task: CrossProjectTask; today: string; compact?: boolean }) {
  const ref = `${task.projects.identifier}-${task.sequence_id}`;
  const href = `/p/${task.projects.identifier}/tasks/${task.sequence_id}`;
  const open = isOpenGroup(task.states.group);

  // Célula da matriz da Equipe: a coluna já diz o estado, e a largura é pouca.
  if (compact) {
    return (
      <Link
        href={href}
        prefetch={false}
        title={`${ref} · ${task.projects.name}`}
        className="flex flex-wrap items-center gap-1.5 rounded-md px-1.5 py-1 text-xs hover:bg-muted"
      >
        <PriorityIcon priority={task.priority} />
        <ProjectMark color={task.projects.color} logoPath={task.projects.logo_path} />
        <span className="shrink-0 font-mono text-muted-foreground">{ref}</span>
        <span className="min-w-0 basis-full wrap-anywhere">{task.title}</span>
        {task.due_date && <DueBadge date={task.due_date} today={today} open={open} />}
      </Link>
    );
  }

  return (
    <Link
      href={href}
      prefetch={false}
      className={cn("group flex items-start gap-3 px-3 py-2.5 transition-colors hover:bg-muted/60", !open && "opacity-70")}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <p className="truncate text-sm font-medium group-hover:underline">{task.title}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span title={t.tasks.badges.ref} className="shrink-0 font-mono text-xs text-muted-foreground">{ref}</span>
          <ProjectBadge name={task.projects.name} color={task.projects.color} logoPath={task.projects.logo_path} />
          <PriorityBadge priority={task.priority} />
          {task.due_date && <DueBadge date={task.due_date} today={today} open={open} />}
        </div>
      </div>
      <div className="shrink-0 pt-0.5">
        <StateBadge name={task.states.name} group={task.states.group} color={task.states.color} />
      </div>
    </Link>
  );
}
