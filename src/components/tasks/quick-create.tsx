"use client";

import { AlignLeft, LayoutTemplate, User } from "lucide-react";
import { useRef, useState } from "react";
import { t } from "@/lib/strings-pt";
import { PRIORITIES, type Priority } from "@/lib/tasks/filters";
import type { LanePreset } from "@/lib/tasks/grouping";
import { cn } from "@/lib/utils";
import { useProject } from "./project-context";
import { PriorityIcon } from "./task-badges";

const strings = t.tasks.newTask;
const select =
  "h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-1.5 text-xs text-foreground outline-none focus-visible:border-primary/60";

/**
 * Nova task. No board, já dá para escolher prioridade, responsável e descrição;
 * o Enter no título continua criando na hora. Fica aberto depois de criar, para
 * cadastrar várias em sequência. Sub-task (parentId) fica só com o título.
 */
export function QuickCreate({ stateId, parentId, preset, placeholder, onClose }: {
  stateId: string;
  parentId?: string;
  preset?: LanePreset;
  placeholder?: string;
  onClose?: () => void;
}) {
  const { actions, isVisible, notify, people, currentUserId, labels } = useProject();
  const detailed = !parentId;
  const initialPriority: Priority = preset?.priority ?? "none";
  const initialAssignee = preset?.assigneeId ?? "";
  const [priority, setPriority] = useState<Priority>(initialPriority);
  const [assignee, setAssignee] = useState(initialAssignee);
  const [describing, setDescribing] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const title = useRef<HTMLInputElement>(null);
  const template = t.tasks.templates.find((item) => item.id === templateId);
  const templateLabel = template
    ? labels.find((label) => label.name.trim().toLowerCase() === template.label.toLowerCase())
    : undefined;

  function applyTemplate(id: string) {
    const next = t.tasks.templates.find((item) => item.id === id);
    setTemplateId(id);
    if (!next) return;
    setPriority(next.priority);
    setDescribing(true);
    const input = title.current;
    if (input && !input.value.trim() && next.titlePrefix) input.value = next.titlePrefix;
    input?.focus();
  }

  const candidates = people
    .filter((person) => person.hasAccess)
    .sort((a, b) => (a.userId === currentUserId ? -1 : b.userId === currentUserId ? 1 : a.name.localeCompare(b.name, "pt-BR")));

  function close() {
    onClose?.();
  }

  return (
    <form
      aria-label={detailed ? strings.label : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        // Le do campo, nao de estado: quem digita rapido envia antes do React renderizar.
        const form = event.currentTarget;
        const data = new FormData(form);
        const name = String(data.get("title") ?? "").trim();
        if (!name) return;
        const descriptionMd = String(data.get("description") ?? "").trim();
        const created = actions.create({
          ...preset,
          title: name,
          stateId,
          parentId,
          ...(detailed && {
            // A raia ja preencheu os campos; o que vale e o que esta escolhido neles.
            assigneeId: undefined,
            priority,
            assigneeIds: assignee ? [assignee] : [],
            ...(templateLabel && { labelIds: [templateLabel.id] }),
            ...(descriptionMd && { descriptionMd }),
          }),
        });
        if (!parentId && !isVisible(created)) notify({ text: t.filters.createdHidden });
        form.reset();
        setPriority(initialPriority);
        setAssignee(initialAssignee);
        setDescribing(false);
        setTemplateId("");
        title.current?.focus();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && onClose) {
          event.stopPropagation();
          close();
        }
      }}
      onBlur={(event) => {
        // Fecha só quando o foco sai do formulário inteiro e não há nada escrito.
        const form = event.currentTarget;
        if (form.contains(event.relatedTarget as Node | null)) return;
        const data = new FormData(form);
        const empty = !String(data.get("title") ?? "").trim() && !String(data.get("description") ?? "").trim();
        if (empty) close();
      }}
      className={cn(detailed && "space-y-1.5 rounded-lg border border-primary/30 bg-card p-1.5 shadow-sm")}
    >
      <input
        ref={title}
        name="title"
        autoFocus={Boolean(onClose)}
        autoComplete="off"
        maxLength={300}
        placeholder={placeholder ?? t.tasks.titlePlaceholder}
        aria-label={placeholder ?? t.tasks.titlePlaceholder}
        className={cn(
          "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm",
          detailed && "border-transparent bg-transparent font-medium focus-visible:border-input",
        )}
      />

      {detailed && (
        <>
          <div className="flex items-center gap-1.5">
            <label className="flex min-w-0 flex-1 items-center gap-1" title={strings.priority}>
              <PriorityIcon priority={priority} />
              <select
                aria-label={strings.priority}
                value={priority}
                onChange={(event) => setPriority(event.target.value as Priority)}
                className={select}
              >
                {PRIORITIES.map((value) => (
                  <option key={value} value={value}>
                    {t.tasks.priorities[value]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-0 flex-1 items-center gap-1" title={strings.assignee}>
              <User className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <select
                aria-label={strings.assignee}
                value={assignee}
                onChange={(event) => setAssignee(event.target.value)}
                className={select}
              >
                <option value="">{strings.nobody}</option>
                {candidates.map((person) => (
                  <option key={person.userId} value={person.userId}>
                    {person.userId === currentUserId ? strings.me(person.name) : person.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex min-w-0 items-center gap-1" title={strings.template}>
            <LayoutTemplate className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <select
              aria-label={strings.template}
              value={templateId}
              onChange={(event) => applyTemplate(event.target.value)}
              className={select}
            >
              <option value="">{strings.blank}</option>
              {t.tasks.templates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          {describing ? (
            <textarea
              key={templateId}
              defaultValue={template?.description}
              name="description"
              autoFocus={!template}
              rows={template ? 8 : 3}
              maxLength={100_000}
              aria-label={strings.description}
              placeholder={strings.descriptionPlaceholder}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              className="w-full resize-y rounded-md border border-input bg-background px-2 py-1.5 text-xs"
            />
          ) : (
            <button
              type="button"
              onClick={() => setDescribing(true)}
              className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <AlignLeft className="size-3.5" aria-hidden />
              {strings.addDescription}
            </button>
          )}

          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[11px] text-muted-foreground">{strings.hint}</span>
            <button
              type="submit"
              className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground shadow-sm shadow-primary/30 hover:bg-primary/85"
            >
              {strings.submit}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
