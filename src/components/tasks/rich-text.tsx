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
import { t } from "@/lib/strings-pt";
import { cn } from "@/lib/utils";

const strings = t.tasks.detail;
const AUTOSAVE_MS = 800;

/** Mesmo schema do editor, com a imagem que sabe abrir anexos privados. */
const extensions = editorExtensions.map((extension) => (extension.name === "image" ? AttachmentImage : extension));

export type ImageUploader = (file: File) => Promise<string | null>;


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
}: {
  value: string;
  editable: boolean;
  label: string;
  onSave: (markdown: string) => void;
  /** Envia a imagem como anexo da task e devolve o caminho no Storage. */
  onUploadImage?: ImageUploader;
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

  useEffect(() => {
    saveRef.current = onSave;
    uploadRef.current = onUploadImage;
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
    onUpdate: () => {
      setStatus("saving");
      if (pending.current) clearTimeout(pending.current);
      pending.current = setTimeout(flush, AUTOSAVE_MS);
    },
    onBlur: () => flush(),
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
