"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { createProjectAction } from "@/app/(app)/projects/actions";
import { ErrorMessage, Field } from "@/components/forms/field";
import { t } from "@/lib/strings-pt";

const strings = t.projects;

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={pending}
      className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/80 disabled:opacity-60"
    >
      {pending ? strings.creating : strings.create}
    </button>
  );
}

/**
 * Botão "+" que abre a janela de novo projeto. O envio continua pela mesma Server
 * Action: com erro, ela volta para /projects?error=..., e a janela reabre com a mensagem.
 */
export function NewProjectDialog({ errorMessage }: { errorMessage: string | null }) {
  const [open, setOpen] = useState(Boolean(errorMessage));
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
      >
        <Plus className="size-4" aria-hidden />
        {strings.newTitle}
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          // Clique fora da caixa (no fundo escuro) fecha.
          if (event.target === event.currentTarget) setOpen(false);
        }}
        aria-labelledby="novo-projeto-titulo"
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border bg-background p-0 text-foreground shadow-lg backdrop:bg-black/50"
      >
        <div className="flex items-center justify-between border-b p-4">
          <div>
            <h2 id="novo-projeto-titulo" className="font-semibold">{strings.newTitle}</h2>
            <p className="text-xs text-muted-foreground">{strings.newHint}</p>
          </div>
          <button
            onClick={() => setOpen(false)}
            aria-label={t.shortcuts.close}
            className="flex size-8 items-center justify-center rounded-md hover:bg-muted"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <form action={createProjectAction} className="space-y-4 p-4">
          {errorMessage && <ErrorMessage>{errorMessage}</ErrorMessage>}
          <Field label={t.common.name} name="name" required maxLength={100} autoFocus />
          <Field
            label={strings.identifier}
            name="identifier"
            required
            pattern="[A-Za-z][A-Za-z0-9]{1,9}"
            maxLength={10}
            hint={strings.identifierHint}
            className="uppercase"
          />
          <Field label={t.common.description} name="description" maxLength={2000} />
          <Field label={t.common.color} name="color" type="color" defaultValue="#3b82f6" className="h-10 p-1" />
          <div className="flex justify-end gap-2 border-t pt-4">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md border px-4 py-2 text-sm hover:bg-muted"
            >
              {strings.cancel}
            </button>
            <Submit />
          </div>
        </form>
      </dialog>
    </>
  );
}
