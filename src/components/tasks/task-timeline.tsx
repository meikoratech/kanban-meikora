"use client";

import { ImagePlus, Pencil, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useId, useMemo, useRef, useState } from "react";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, attachmentMarkdown, imageFiles } from "@/lib/editor/image-files";
import { mentionQuery, mentionsToPlain, plainToMentions, type MentionPerson } from "@/lib/comments/mentions";
import { t } from "@/lib/strings-pt";
import type { TaskHistory } from "@/lib/tasks/queries";
import { normalizeText } from "@/lib/tasks/search";
import { cn } from "@/lib/utils";
import type { ServiceError } from "@/server/services/result";
import { useProject } from "./project-context";
import { TaskAttachments } from "./task-attachments";
import { useTaskHistory, useTaskHistoryActions, type UploadOutcome } from "./use-project-data";

const strings = t.tasks.detail;
const MarkdownView = dynamic(() => import("./rich-text").then((module) => module.MarkdownView), { ssr: false });

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

type Activity = TaskHistory["activity"][number];
type Comment = TaskHistory["comments"][number];
type Entry = { kind: "comment"; at: string; item: Comment } | { kind: "activity"; at: string; item: Activity };
type Filter = keyof typeof strings.timelineFilters;

const nameOf = (profile: { full_name: string | null; email: string } | null) =>
  profile?.full_name || profile?.email || strings.unknownPerson;

function describe({ verb, field, old_value: from, new_value: to }: Activity) {
  const history = strings.history;
  if (verb === "created" || verb === "archived" || verb === "unarchived") return history[verb];
  if (verb === "assigned") return history.assigned(to ?? strings.unknownPerson);
  if (verb === "unassigned") return history.unassigned(from ?? strings.unknownPerson);
  if (verb === "labeled") return history.labeled(to ?? "");
  if (verb === "unlabeled") return history.unlabeled(from ?? "");
  if (verb === "attached") return history.attached(to ?? "");
  if (verb === "detached") return history.detached(from ?? "");
  if (field === "description") return history.description;
  return history.changed(history.fields[field ?? ""] ?? field ?? "", from, to);
}

/** Por onde a mudanca entrou: o aceite pede web ou MCP em cada linha. */
export function SourceBadge({ source }: { source: string }) {
  const label = source === "mcp" ? strings.viaClaude : source === "system" ? strings.viaSystem : strings.viaWeb;
  return (
    <span
      className={cn(
        "rounded px-1 py-0.5 text-[10px] font-medium",
        source === "mcp" ? "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200" : "bg-muted text-muted-foreground",
      )}
    >
      {label}
    </span>
  );
}

/**
 * Campo de comentario com @mencao. A lista mostra quem tem acesso ao projeto; ao
 * enviar, cada "@Nome" de uma dessas pessoas vira o link que o banco le.
 */
function CommentComposer({
  initial = "",
  submitLabel,
  onSubmit,
  onCancel,
  autoFocus,
  onUploadImage,
}: {
  initial?: string;
  submitLabel: string;
  onSubmit: (bodyMd: string) => Promise<UploadOutcome>;
  onCancel?: () => void;
  autoFocus?: boolean;
  /** Envia a imagem como anexo da task; o comentario leva `![nome](attachment:...)`. */
  onUploadImage?: (file: File) => Promise<string | null>;
}) {
  const { people } = useProject();
  const candidates: MentionPerson[] = useMemo(
    () => people.filter((person) => person.hasAccess).map((person) => ({ userId: person.userId, name: person.name })),
    [people],
  );
  const [text, setText] = useState(() => mentionsToPlain(initial));
  const [query, setQuery] = useState<{ start: number; query: string } | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [sending, setSending] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [sendingImages, setSendingImages] = useState(0);
  const [imageError, setImageError] = useState<string | null>(null);
  const listId = useId();

  /** Envia e coloca cada imagem no ponto do cursor, numa linha propria. */
  async function addImages(files: File[]) {
    if (!onUploadImage || files.length === 0) return;
    setImageError(null);
    for (const file of files) {
      if (file.size > MAX_IMAGE_BYTES) {
        setImageError(t.tasks.detail.editor.imageTooBig(file.name));
        continue;
      }
      setSendingImages((count) => count + 1);
      const path = await onUploadImage(file);
      setSendingImages((count) => count - 1);
      if (!path) {
        setImageError(t.tasks.detail.editor.imageFailed(file.name));
        continue;
      }
      const markdown = attachmentMarkdown(path, file.name);
      setText((current) => {
        const caret = area.current?.selectionStart ?? current.length;
        const before = current.slice(0, caret);
        const after = current.slice(caret);
        const lead = before && !before.endsWith("\n") ? "\n" : "";
        return `${before}${lead}${markdown}\n${after}`;
      });
    }
  }

  const matches = query
    ? candidates.filter((person) => normalizeText(person.name).includes(normalizeText(query.query))).slice(0, 6)
    : [];

  function updateQuery(value: string, caret: number) {
    const next = mentionQuery(value, caret);
    setQuery(next);
    setHighlight(0);
  }

  function choose(person: MentionPerson) {
    if (!query || !area.current) return;
    const caret = area.current.selectionStart;
    const inserted = `@${person.name} `;
    const value = text.slice(0, query.start) + inserted + text.slice(caret);
    setText(value);
    setQuery(null);
    const position = query.start + inserted.length;
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(position, position);
    });
  }

  async function submit() {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    const outcome = await onSubmit(plainToMentions(clean, candidates));
    setSending(false);
    if (outcome === "ok") setText("");
  }

  const open = matches.length > 0;
  return (
    <div className="relative space-y-1.5">
      <textarea
        ref={area}
        value={text}
        rows={3}
        maxLength={100_000}
        autoFocus={autoFocus}
        placeholder={strings.commentPlaceholder}
        aria-label={strings.commentPlaceholder}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${listId}-${highlight}` : undefined}
        onChange={(event) => {
          setText(event.target.value);
          updateQuery(event.target.value, event.target.selectionStart);
        }}
        onClick={(event) => updateQuery(text, event.currentTarget.selectionStart)}
        onPaste={(event) => {
          const files = imageFiles(event.clipboardData?.files);
          if (!onUploadImage || files.length === 0) return;
          event.preventDefault();
          void addImages(files);
        }}
        onDragOver={(event) => {
          if (onUploadImage && event.dataTransfer.types.includes("Files")) event.preventDefault();
        }}
        onDrop={(event) => {
          const files = imageFiles(event.dataTransfer?.files);
          if (!onUploadImage || files.length === 0) return;
          event.preventDefault();
          event.stopPropagation();
          void addImages(files);
        }}
        onKeyDown={(event) => {
          if (open) {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const step = event.key === "ArrowDown" ? 1 : -1;
              setHighlight((current) => (current + step + matches.length) % matches.length);
              return;
            }
            if (event.key === "Enter" || event.key === "Tab") {
              event.preventDefault();
              choose(matches[highlight]);
              return;
            }
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setQuery(null);
              return;
            }
          }
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void submit();
          }
          if (event.key === "Escape" && onCancel) {
            event.stopPropagation();
            onCancel();
          }
        }}
        className="w-full resize-y rounded-md border border-input bg-background p-2 text-sm"
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={strings.mentionList}
          className="absolute z-30 w-64 overflow-hidden rounded-md border bg-popover text-sm text-popover-foreground shadow-md"
        >
          {matches.map((person, index) => (
            <li
              key={person.userId}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === highlight}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(person);
              }}
              className={cn("cursor-pointer truncate px-2 py-1.5", index === highlight && "bg-accent")}
            >
              @{person.name}
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-end gap-2">
        {onUploadImage && (
          <>
            <input
              ref={picker}
              type="file"
              accept={IMAGE_TYPES.join(",")}
              multiple
              hidden
              onChange={(event) => {
                void addImages(imageFiles(event.target.files));
                event.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => picker.current?.click()}
              className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ImagePlus className="size-3.5" aria-hidden />
              {sendingImages > 0 ? t.tasks.detail.editor.imageSending : t.tasks.detail.editor.image}
            </button>
          </>
        )}
        <span className={cn("mr-auto text-[11px]", imageError ? "text-destructive" : "text-muted-foreground")}>
          {imageError ?? strings.commentHint}
        </span>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-md px-2 py-1 text-xs hover:bg-muted">
            {strings.commentCancel}
          </button>
        )}
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!text.trim() || sending}
          className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50"
        >
          {submitLabel}
        </button>
      </div>
    </div>
  );
}

function CommentItem({
  comment,
  editable,
  onUpdate,
  onDelete,
}: {
  comment: Comment;
  editable: boolean;
  onUpdate: (bodyMd: string) => Promise<UploadOutcome>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <li className="rounded-md border p-2">
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{nameOf(comment.profiles)}</span>
        {strings.commented}
        {comment.source && <SourceBadge source={comment.source} />}
        <span>· {dateFormat.format(new Date(comment.created_at))}</span>
        {comment.edited_at && <span>({strings.edited})</span>}
        {editable && !editing && (
          <span className="ml-auto flex gap-0.5">
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={strings.commentEdit}
              title={strings.commentEdit}
              className="flex size-6 items-center justify-center rounded hover:bg-muted"
            >
              <Pencil className="size-3" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(strings.commentDeleteConfirm)) onDelete();
              }}
              aria-label={strings.commentDelete}
              title={strings.commentDelete}
              className="flex size-6 items-center justify-center rounded hover:bg-muted"
            >
              <Trash2 className="size-3" aria-hidden />
            </button>
          </span>
        )}
      </p>
      {editing ? (
        <div className="mt-2">
          <CommentComposer
            initial={comment.body_md}
            submitLabel={strings.commentSave}
            autoFocus
            onCancel={() => setEditing(false)}
            onSubmit={async (bodyMd) => {
              const outcome = await onUpdate(bodyMd);
              if (outcome === "ok") setEditing(false);
              return outcome;
            }}
          />
        </div>
      ) : (
        <MarkdownView value={comment.body_md} className="mt-1" />
      )}
    </li>
  );
}

/** Comentarios e atividade na mesma linha do tempo, do mais antigo ao mais novo. */
export function TaskTimeline({
  seq,
  taskId,
  editable,
}: {
  seq: number;
  taskId: string;
  editable: boolean;
}) {
  const { project, currentUserId, notify } = useProject();
  const history = useTaskHistory(project.id, seq, taskId);
  const actions = useTaskHistoryActions(project.id, seq, taskId);
  const [filter, setFilter] = useState<Filter>("all");

  const report = (outcome: UploadOutcome) => {
    if (outcome !== "ok") notify({ text: t.tasks.errors[outcome as ServiceError] });
    return outcome;
  };

  const entries = useMemo(() => {
    if (!history.data) return [];
    const all: Entry[] = [
      ...history.data.comments.map((item) => ({ kind: "comment" as const, at: item.created_at, item })),
      ...history.data.activity.map((item) => ({ kind: "activity" as const, at: item.created_at, item })),
    ];
    return all
      .filter((entry) => filter === "all" || (filter === "comments") === (entry.kind === "comment"))
      .sort((a, b) => a.at.localeCompare(b.at));
  }, [filter, history.data]);

  return (
    <>
      <TaskAttachments
        attachments={history.data?.attachments ?? []}
        editable={editable}
        onUpload={actions.upload}
        onRemove={async (id) => report(await actions.removeAttachment(id))}
      />
      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-medium">{strings.timeline}</h3>
          <div role="group" aria-label={strings.timeline} className="ml-auto flex gap-0.5 rounded-md border p-0.5 text-xs">
            {(Object.keys(strings.timelineFilters) as Filter[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn("rounded px-2 py-0.5", filter === key ? "bg-accent font-medium" : "text-muted-foreground hover:bg-muted")}
              >
                {strings.timelineFilters[key]}
              </button>
            ))}
          </div>
        </div>
        {history.isPending && <p className="text-xs text-muted-foreground">{t.common.loading}</p>}
        {history.data && entries.length === 0 && <p className="text-xs text-muted-foreground">{strings.noHistory}</p>}
        <ol className="space-y-2">
          {entries.map((entry) =>
            entry.kind === "comment" ? (
              <CommentItem
                key={`c-${entry.item.id}`}
                comment={entry.item}
                editable={editable && entry.item.author_id === currentUserId}
                onUpdate={async (bodyMd) => report(await actions.updateComment(entry.item.id, bodyMd))}
                onDelete={async () => report(await actions.deleteComment(entry.item.id))}
              />
            ) : (
              <li key={`a-${entry.item.id}`} className="flex flex-wrap items-center gap-1 px-1 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{nameOf(entry.item.profiles)}</span>
                <span>{describe(entry.item)}</span>
                <SourceBadge source={entry.item.source} />
                <span>· {dateFormat.format(new Date(entry.item.created_at))}</span>
              </li>
            ),
          )}
        </ol>
        {editable && (
          <CommentComposer
            submitLabel={strings.commentSend}
            onSubmit={async (bodyMd) => report(await actions.addComment(bodyMd))}
            onUploadImage={actions.uploadImage}
          />
        )}
      </section>
    </>
  );
}
