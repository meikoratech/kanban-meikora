"use client";

import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Code,
  Heading2,
  ImagePlus,
  Italic,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  Redo2,
  SquareCode,
  Strikethrough,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AttachmentImage } from "@/lib/editor/attachment-image";
import { editorExtensions } from "@/lib/editor/extensions";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, attachmentMarkdown, imageFiles } from "@/lib/editor/image-files";
import { mentionQuery, type MentionPerson } from "@/lib/comments/mentions";
import { normalizeText } from "@/lib/tasks/search";
import { t } from "@/lib/strings-pt";
import { cn } from "@/lib/utils";

const strings = t.tasks.detail;
const AUTOSAVE_MS = 800;

/** Mesmo schema do editor, com a imagem que sabe abrir anexos privados. */
const extensions = editorExtensions.map((extension) => (extension.name === "image" ? AttachmentImage : extension));

export type ImageUploader = (file: File) => Promise<string | null>;

type MentionState = { from: number; to: number; query: string; top: number; left: number };


/**
 * Carregado sob demanda pelo painel (next/dynamic): o Tiptap so baixa quando a
 * task abre, e o board fica leve.
 */

type ToolbarItem = {
  label: string;
  icon: LucideIcon;
  run: (editor: Editor) => void;
  active?: (editor: Editor) => boolean;
};

function askLink(editor: Editor) {
  const current = (editor.getAttributes("link").href as string | undefined) ?? "";
  const href = window.prompt(strings.editor.linkPrompt, current);
  if (href === null) return;
  const chain = editor.chain().focus().extendMarkRange("link");
  if (href.trim() === "") chain.unsetLink().run();
  else chain.setLink({ href: href.trim() }).run();
}

const toolbar: ToolbarItem[][] = [
  [
    { label: strings.editor.bold, icon: Bold, run: (e) => e.chain().focus().toggleBold().run(), active: (e) => e.isActive("bold") },
    { label: strings.editor.italic, icon: Italic, run: (e) => e.chain().focus().toggleItalic().run(), active: (e) => e.isActive("italic") },
    { label: strings.editor.strike, icon: Strikethrough, run: (e) => e.chain().focus().toggleStrike().run(), active: (e) => e.isActive("strike") },
    { label: strings.editor.code, icon: Code, run: (e) => e.chain().focus().toggleCode().run(), active: (e) => e.isActive("code") },
    { label: strings.editor.link, icon: LinkIcon, run: askLink, active: (e) => e.isActive("link") },
  ],
  [
    {
      label: strings.editor.heading,
      icon: Heading2,
      run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
      active: (e) => e.isActive("heading"),
    },
    { label: strings.editor.bulletList, icon: List, run: (e) => e.chain().focus().toggleBulletList().run(), active: (e) => e.isActive("bulletList") },
    { label: strings.editor.orderedList, icon: ListOrdered, run: (e) => e.chain().focus().toggleOrderedList().run(), active: (e) => e.isActive("orderedList") },
    { label: strings.editor.taskList, icon: ListChecks, run: (e) => e.chain().focus().toggleTaskList().run(), active: (e) => e.isActive("taskList") },
    { label: strings.editor.codeBlock, icon: SquareCode, run: (e) => e.chain().focus().toggleCodeBlock().run(), active: (e) => e.isActive("codeBlock") },
    { label: strings.editor.quote, icon: Quote, run: (e) => e.chain().focus().toggleBlockquote().run(), active: (e) => e.isActive("blockquote") },
  ],
  [
    { label: strings.editor.undo, icon: Undo2, run: (e) => e.chain().focus().undo().run() },
    { label: strings.editor.redo, icon: Redo2, run: (e) => e.chain().focus().redo().run() },
  ],
];

export function Toolbar({ editor, onImage }: { editor: Editor; onImage?: () => void }) {
  // Re-renderiza a barra so quando muda o que esta ativo.
  const active = useEditorState({
    editor,
    selector: ({ editor: current }): Record<string, boolean> =>
      Object.fromEntries(toolbar.flat().map((item) => [item.label, item.active?.(current) ?? false])),
  });
  return (
    <div role="toolbar" aria-label={strings.editor.toolbar} className="flex flex-wrap items-center gap-0.5 border-b p-1">
      {toolbar.map((group, groupIndex) => (
        <div key={groupIndex} className="flex items-center gap-0.5 border-r pr-0.5 last:border-r-0">
          {group.map((item) => {
            const pressed = item.active ? active[item.label] : undefined;
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                title={item.label}
                aria-label={item.label}
                aria-pressed={pressed}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => item.run(editor)}
                className={cn(
                  "flex size-7 items-center justify-center rounded hover:bg-muted",
                  pressed && "bg-accent text-accent-foreground",
                )}
              >
                <Icon className="size-3.5" aria-hidden />
              </button>
            );
          })}
        </div>
      ))}
      {onImage && (
        <button
          type="button"
          title={strings.editor.image}
          aria-label={strings.editor.image}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onImage}
          className="ml-auto flex h-7 items-center gap-1 rounded px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ImagePlus className="size-3.5" aria-hidden />
          {strings.editor.image}
        </button>
      )}
    </div>
  );
}

/** O serializador deixa linhas em branco no fim quando o ultimo bloco fica vazio. */
export const toMarkdown = (editor: Editor) => editor.getMarkdown().replace(/\s+$/, "");

/**
 * Descricao com autosave depois da pausa de digitacao. O que chega do servidor (do
 * Claude ou de outra aba) so substitui o texto quando nao ha nada pendente e o
 * editor nao esta em uso, para nao apagar o que se digita.
 */
export function DescriptionEditor({
  value,
  editable,
  label,
  onSave,
  onUploadImage,
  mentionPeople,
}: {
  value: string;
  editable: boolean;
  label: string;
  onSave: (markdown: string) => void;
  /** Envia a imagem como anexo da task e devolve o caminho no Storage. */
  onUploadImage?: ImageUploader;
  /** Quem pode ser citado com @ (quem tem acesso ao projeto). */
  mentionPeople?: MentionPerson[];
}) {
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const uploadRef = useRef(onUploadImage);
  const [sendingImages, setSendingImages] = useState(0);
  const [imageError, setImageError] = useState<string | null>(null);
  const saveRef = useRef(onSave);
  const lastSaved = useRef(value);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  // As callbacks do Tiptap ficam presas na criacao: o editor vem sempre daqui.
  const editorRef = useRef<Editor | null>(null);
  const [mention, setMention] = useState<MentionState | null>(null);
  const mentionRef = useRef<{ state: MentionState | null; matches: MentionPerson[]; highlight: number }>({
    state: null,
    matches: [],
    highlight: 0,
  });
  const [highlight, setHighlight] = useState(0);
  const peopleRef = useRef(mentionPeople);
  const mentionMatches = mention
    ? (mentionPeople ?? []).filter((person) => normalizeText(person.name).includes(normalizeText(mention.query))).slice(0, 6)
    : [];
  useEffect(() => {
    mentionRef.current = { state: mention, matches: mentionMatches, highlight };
  });

  /** "@ana" logo antes do cursor, no mesmo paragrafo, abre a lista de pessoas. */
  function checkMention(current: Editor) {
    if (!peopleRef.current?.length || !current.isEditable) return setMention(null);
    const { $from, empty } = current.state.selection;
    if (!empty || $from.parent.type.spec.code) return setMention(null);
    const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
    const found = mentionQuery(before, before.length);
    if (!found) return setMention(null);
    const from = $from.pos - (before.length - found.start);
    const coords = current.view.coordsAtPos(from);
    setMention((old) => {
      if (old?.from !== from || old.query !== found.query) setHighlight(0);
      return { from, to: $from.pos, query: found.query, top: coords.bottom + 4, left: coords.left };
    });
  }

  function chooseMention(person: MentionPerson) {
    const current = editorRef.current;
    const state = mentionRef.current.state;
    if (!current || !state) return;
    current
      .chain()
      .focus()
      .deleteRange({ from: state.from, to: state.to })
      .insertContent([
        { type: "text", text: `@${person.name.replace(/[[\]]/g, "")}`, marks: [{ type: "link", attrs: { href: `mention:${person.userId}` } }] },
        { type: "text", text: " " },
      ])
      .unsetMark("link")
      .run();
    setMention(null);
  }

  useEffect(() => {
    saveRef.current = onSave;
    uploadRef.current = onUploadImage;
    peopleRef.current = mentionPeople;
  });

  /** Envia cada imagem e a coloca onde estava o cursor (ou onde foi solta). */
  async function insertImages(files: File[], at?: number) {
    const upload = uploadRef.current;
    const current = editorRef.current;
    if (!upload || !current || files.length === 0) return;
    setImageError(null);
    for (const file of files) {
      if (file.size > MAX_IMAGE_BYTES) {
        setImageError(strings.editor.imageTooBig(file.name));
        continue;
      }
      setSendingImages((count) => count + 1);
      const path = await upload(file);
      setSendingImages((count) => count - 1);
      if (!path || current.isDestroyed) {
        setImageError(strings.editor.imageFailed(file.name));
        continue;
      }
      const chain = current.chain().focus();
      const markdown = attachmentMarkdown(path, file.name);
      if (at !== undefined) chain.insertContentAt(at, markdown, { contentType: "markdown" }).run();
      else chain.insertContent(markdown, { contentType: "markdown" }).run();
    }
  }

  const editor = useEditor({
    extensions,
    content: value,
    contentType: "markdown",
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        "aria-label": label,
        "aria-multiline": "true",
        role: "textbox",
        class: "rich-text min-h-32 px-3 py-2 text-sm focus:outline-none",
      },
      handleKeyDown: (_view, event) => {
        const { state, matches, highlight: index } = mentionRef.current;
        if (!state || matches.length === 0) return false;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          const step = event.key === "ArrowDown" ? 1 : -1;
          setHighlight((index + step + matches.length) % matches.length);
          return true;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          chooseMention(matches[index] ?? matches[0]);
          return true;
        }
        if (event.key === "Escape") {
          event.stopPropagation();
          setMention(null);
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const files = imageFiles(event.clipboardData?.files);
        if (!uploadRef.current || files.length === 0) return false;
        event.preventDefault();
        void insertImages(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = imageFiles(event.dataTransfer?.files);
        if (moved || !uploadRef.current || files.length === 0) return false;
        event.preventDefault();
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void insertImages(files, position);
        return true;
      },
    },
    onCreate: ({ editor: created }) => {
      editorRef.current = created;
    },
    onSelectionUpdate: ({ editor: current }) => checkMention(current),
    onUpdate: ({ editor: current }) => {
      checkMention(current);
      setStatus("saving");
      if (pending.current) clearTimeout(pending.current);
      pending.current = setTimeout(flush, AUTOSAVE_MS);
    },
    onBlur: () => {
      setMention(null);
      flush();
    },
  });

  function flush() {
    const hadPending = pending.current !== null;
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    if (!hadPending) return;
    const current = editorRef.current;
    if (!current || current.isDestroyed) return;
    const markdown = toMarkdown(current);
    if (markdown !== lastSaved.current) {
      lastSaved.current = markdown;
      saveRef.current(markdown);
    }
    setStatus("saved");
  }

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  useEffect(() => {
    if (!editor || pending.current || editor.isFocused) return;
    if (value === lastSaved.current) return;
    lastSaved.current = value;
    editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
  }, [editor, value]);

  // Fechar o painel nao pode perder o que esperava a pausa.
  useEffect(
    () => () => {
      if (!pending.current || !editor || editor.isDestroyed) return;
      clearTimeout(pending.current);
      const markdown = toMarkdown(editor);
      if (markdown !== lastSaved.current) saveRef.current(markdown);
    },
    [editor],
  );

  return (
    <div className={cn("rounded-md border border-input bg-background", !editable && "opacity-80")}>
      {editor && editable && (
        <Toolbar editor={editor} onImage={onUploadImage ? () => picker.current?.click() : undefined} />
      )}
      {onUploadImage && (
        <input
          ref={picker}
          type="file"
          accept={IMAGE_TYPES.join(",")}
          multiple
          hidden
          onChange={(event) => {
            void insertImages(imageFiles(event.target.files));
            event.target.value = "";
          }}
        />
      )}
      <EditorContent editor={editor} />
      {mention && mentionMatches.length > 0 && (
        <ul
          role="listbox"
          aria-label={strings.mentionList}
          style={{ top: mention.top, left: mention.left }}
          className="fixed z-50 w-64 overflow-hidden rounded-md border bg-popover text-sm text-popover-foreground shadow-md"
        >
          {mentionMatches.map((person, index) => (
            <li
              key={person.userId}
              role="option"
              aria-selected={index === highlight}
              onMouseDown={(event) => {
                event.preventDefault();
                chooseMention(person);
              }}
              className={cn("cursor-pointer truncate px-2 py-1.5", index === highlight && "bg-accent")}
            >
              @{person.name}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <p aria-live="polite" className="flex h-5 items-center gap-2 px-3 pb-1 text-[11px] text-muted-foreground">
          {imageError ? (
            <span className="text-destructive">{imageError}</span>
          ) : (
            onUploadImage && sendingImages === 0 && <span>{strings.editor.imageHint}</span>
          )}
          <span className="ml-auto">
            {sendingImages > 0
              ? strings.editor.imageSending
              : status === "saving"
                ? strings.saving
                : status === "saved"
                  ? strings.saved
                  : ""}
          </span>
        </p>
      )}
    </div>
  );
}

/** Markdown so leitura, pelo mesmo schema do editor: tag desconhecida nao entra no DOM. */
export function MarkdownView({ value, className }: { value: string; className?: string }) {
  const editor = useEditor(
    {
      extensions,
      content: value,
      contentType: "markdown",
      editable: false,
      immediatelyRender: false,
      editorProps: { attributes: { class: cn("rich-text text-sm", className) } },
    },
    [value],
  );
  if (!editor) return <p className={cn("text-sm whitespace-pre-wrap", className)}>{value}</p>;
  return <EditorContent editor={editor} />;
}
