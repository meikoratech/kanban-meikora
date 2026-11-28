"use client";

import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { AlertTriangle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Toolbar, toMarkdown } from "@/components/tasks/rich-text";
import { Button } from "@/components/ui/button";
import { editorExtensions } from "@/lib/editor/extensions";
import { t } from "@/lib/strings-pt";
import { cn } from "@/lib/utils";
import type { PageState, SaveResult } from "@/server/services/pages";
import type { ServiceError } from "@/server/services/result";

const strings = t.docs;
const AUTOSAVE_MS = 800;

/** O que o servidor tem agora. Vem da leitura direta do Supabase, renovada pelo Realtime. */
export type EditorPage = { id: string; version: number; title: string; contentMd: string; updatedBy: string | null };

type SaveInput = { pageId: string; expectedVersion: number; title: string; contentMd: string };
type Status = "idle" | "saving" | "saved" | "unsaved";

/**
 * Editor da pagina, carregado sob demanda. Salva depois da pausa de digitacao com a
 * versao em que o texto se baseia. Se outra pessoa salvou antes, nada e gravado: o
 * texto fica no editor e o aviso oferece recarregar, copiar ou salvar por cima.
 */
export function PageEditor({
  page,
  editable,
  onSave,
  onSaved,
}: {
  page: EditorPage;
  editable: boolean;
  onSave: (input: SaveInput) => Promise<SaveResult>;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(page.title);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<ServiceError | null>(null);
  const [conflict, setConflict] = useState<PageState | null>(null);
  const [copied, setCopied] = useState<"ok" | null>(null);
  const [manualCopy, setManualCopy] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // As callbacks do Tiptap ficam presas na criacao: o estado vivo fica em refs.
  const editorRef = useRef<Editor | null>(null);
  const titleRef = useRef(page.title);
  const base = useRef(page.version);
  const lastSaved = useRef({ title: page.title, contentMd: page.contentMd });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(false);
  const again = useRef(false);
  const conflictRef = useRef<PageState | null>(null);
  const saveRef = useRef(onSave);
  const savedRef = useRef(onSaved);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const savedOnce = useRef(false);

  useEffect(() => {
    saveRef.current = onSave;
    savedRef.current = onSaved;
  });

  const current = useCallback(() => {
    const editor = editorRef.current;
    const contentMd = editor && !editor.isDestroyed ? toMarkdown(editor) : lastSaved.current.contentMd;
    return { title: titleRef.current.trim(), contentMd };
  }, []);

  const isDirty = useCallback(() => {
    const now = current();
    return now.title !== lastSaved.current.title || now.contentMd !== lastSaved.current.contentMd;
  }, [current]);

  const showConflict = useCallback((state: PageState) => {
    conflictRef.current = state;
    setConflict(state);
    setStatus("unsaved");
  }, []);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (conflictRef.current) return;
    if (inFlight.current) {
      again.current = true;
      return;
    }
    const sent = current();
    if (sent.title === lastSaved.current.title && sent.contentMd === lastSaved.current.contentMd) {
      setStatus((value) => (value === "saving" ? (savedOnce.current ? "saved" : "idle") : value));
      return;
    }

    inFlight.current = true;
    setSaving(true);
    setStatus("saving");
    const result = await saveRef
      .current({ pageId: page.id, expectedVersion: base.current, ...sent })
      .catch(() => ({ ok: false, error: "failed" }) as const);
    inFlight.current = false;
    setSaving(false);

    if (result.ok) {
      base.current = result.data.version;
      lastSaved.current = sent;
      savedOnce.current = true;
      setError(null);
      setStatus("saved");
      savedRef.current();
    } else if (result.error === "conflict" && result.current) {
      showConflict(result.current);
      return;
    } else {
      setError(result.error);
      setStatus("unsaved");
    }
    if (again.current || isDirty()) {
      again.current = false;
      if (result.ok) void flushRef.current();
    }
  }, [current, isDirty, page.id, showConflict]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const schedule = useCallback(() => {
    if (conflictRef.current) {
      setStatus("unsaved");
      return;
    }
    setStatus("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
  }, [flush]);

  const editor = useEditor({
    extensions: editorExtensions,
    content: page.contentMd,
    contentType: "markdown",
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        "aria-label": strings.content,
        "aria-multiline": "true",
        role: "textbox",
        class: "rich-text min-h-[50dvh] px-1 py-2 text-sm focus:outline-none",
      },
    },
    onCreate: ({ editor: created }) => {
      editorRef.current = created;
      // O serializador normaliza o Markdown: a base para comparar e o que ele gera.
      if (lastSaved.current.contentMd === page.contentMd) lastSaved.current.contentMd = toMarkdown(created);
    },
    onUpdate: () => schedule(),
    onBlur: () => void flush(),
  });

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  const load = useCallback(
    (state: { version: number; title: string; contentMd: string }) => {
      base.current = state.version;
      titleRef.current = state.title;
      setTitle(state.title);
      const instance = editorRef.current;
      if (instance && !instance.isDestroyed) {
        instance.commands.setContent(state.contentMd, { contentType: "markdown", emitUpdate: false });
        lastSaved.current = { title: state.title, contentMd: toMarkdown(instance) };
      } else {
        lastSaved.current = { title: state.title, contentMd: state.contentMd };
      }
      conflictRef.current = null;
      setConflict(null);
      setCopied(null);
      setManualCopy(null);
      setStatus("idle");
    },
    [],
  );

  // Versao nova no servidor (outra aba, outra pessoa ou o Claude). Sem nada pendente,
  // o editor so atualiza. Com texto nao salvo, o aviso aparece antes de salvar.
  useEffect(() => {
    if (saving || conflictRef.current || page.version <= base.current) return;
    if (!timer.current && !isDirty()) {
      load(page);
      return;
    }
    showConflict({
      version: page.version,
      title: page.title,
      contentMd: page.contentMd,
      updatedBy: page.updatedBy,
      updatedAt: "",
      updatedSource: null,
      archived: false,
    });
  }, [isDirty, load, page, saving, showConflict]);

  // Sair da pagina nao pode perder o que esperava a pausa, nem o texto em conflito.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (conflictRef.current || timer.current || inFlight.current || isDirty()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (timer.current && !conflictRef.current) {
        clearTimeout(timer.current);
        const sent = current();
        void saveRef.current({ pageId: page.id, expectedVersion: base.current, ...sent }).then((result) => {
          if (result.ok) savedRef.current();
        });
      }
    };
  }, [current, isDirty, page.id]);

  async function copyMine() {
    const mine = current();
    const text = `# ${mine.title}\n\n${mine.contentMd}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied("ok");
    } catch {
      setManualCopy(text);
    }
  }

  function overwrite() {
    if (!conflict || !window.confirm(strings.conflictOverwriteConfirm)) return;
    base.current = conflict.version;
    conflictRef.current = null;
    setConflict(null);
    lastSaved.current = { title: "", contentMd: "\u0000" };
    void flush();
  }

  const conflictName = conflict?.updatedBy ?? strings.someone;

  return (
    <div className="flex flex-col gap-2">
      {conflict && (
        <div role="alert" className="flex flex-col gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <AlertTriangle className="size-4 shrink-0 text-amber-600" aria-hidden />
            {conflict.archived ? strings.conflictArchived : strings.conflictTitle(conflictName)}
          </p>
          {!conflict.archived && <p className="text-muted-foreground">{strings.conflictBody}</p>}
          <div className="flex flex-wrap gap-2">
            {!conflict.archived && (
              <Button size="sm" onClick={() => load(conflict)}>
                {strings.conflictReload}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => void copyMine()}>
              {copied === "ok" ? strings.conflictCopied : strings.conflictCopy}
            </Button>
            {!conflict.archived && editable && (
              <Button size="sm" variant="ghost" onClick={overwrite}>
                {strings.conflictOverwrite}
              </Button>
            )}
          </div>
          {manualCopy !== null && (
            <textarea
              readOnly
              aria-label={strings.conflictCopy}
              className="h-32 w-full rounded border bg-background p-2 font-mono text-xs"
              value={manualCopy}
              onFocus={(event) => event.currentTarget.select()}
            />
          )}
        </div>
      )}

      <input
        value={title}
        readOnly={!editable}
        aria-label={strings.titleLabel}
        maxLength={200}
        onChange={(event) => {
          setTitle(event.target.value);
          titleRef.current = event.target.value;
          schedule();
        }}
        onBlur={() => void flush()}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (!editor) return;
            // Na hora, sem esperar o proximo quadro: o que se digita a seguir vai para o texto.
            editor.commands.setTextSelection(1);
            editor.view.focus();
          }
        }}
        className="w-full bg-transparent text-2xl font-semibold outline-none placeholder:text-muted-foreground"
        placeholder={t.docs.newPage}
      />

      <div className={cn("rounded-md border border-input bg-background", !editable && "border-transparent")}>
        {editor && editable && <Toolbar editor={editor} />}
        <div className="px-3">
          <EditorContent editor={editor} />
        </div>
      </div>

      {editable && (
        <p aria-live="polite" className="h-5 text-right text-[11px] text-muted-foreground">
          {error && status === "unsaved"
            ? strings.errors[error]
            : status === "saving"
              ? strings.saving
              : status === "saved"
                ? strings.saved
                : status === "unsaved"
                  ? strings.unsaved
                  : ""}
        </p>
      )}
    </div>
  );
}
