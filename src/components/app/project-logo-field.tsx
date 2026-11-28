"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { setProjectLogoAction } from "@/app/(app)/p/[identifier]/settings/actions";
import { LOGO_BUCKET, LOGO_MAX_BYTES, newLogoPath } from "@/lib/projects/logo";
import { t } from "@/lib/strings-pt";
import { createClient } from "@/lib/supabase/browser";
import { ProjectMark } from "./project-mark";

const strings = t.projectSettings.logo;

/**
 * O navegador envia a imagem direto ao Storage (a policy confere se é admin do
 * projeto), e só então o projeto passa a apontar para ela. A logo antiga é apagada
 * depois; se apontar falhar, o arquivo novo é apagado.
 */
export function ProjectLogoField({
  projectId,
  color,
  logoPath,
}: {
  projectId: string;
  color: string | null;
  logoPath: string | null;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function apply(path: string | null, uploaded: string | null) {
    const db = createClient();
    const result = await setProjectLogoAction(projectId, path);
    if (!result.ok) {
      if (uploaded) await db.storage.from(LOGO_BUCKET).remove([uploaded]);
      setMessage({ text: strings.failed, error: true });
      return;
    }
    const previous = result.data.previous;
    if (previous && previous !== path) await db.storage.from(LOGO_BUCKET).remove([previous]);
    setMessage({ text: path ? strings.saved : strings.removed, error: false });
    router.refresh();
  }

  async function send(file: File | undefined) {
    if (!file) return;
    setMessage(null);
    const path = newLogoPath(projectId, file.type);
    if (!path) return setMessage({ text: strings.badType, error: true });
    if (file.size > LOGO_MAX_BYTES) return setMessage({ text: strings.tooBig, error: true });

    setBusy(true);
    try {
      const { error } = await createClient()
        .storage.from(LOGO_BUCKET)
        .upload(path, file, { contentType: file.type, cacheControl: "31536000" });
      if (error) return setMessage({ text: strings.failed, error: true });
      await apply(path, path);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setMessage(null);
    setBusy(true);
    try {
      await apply(null, null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 text-sm">
      <span className="font-medium">{strings.title}</span>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex size-12 items-center justify-center rounded-lg border bg-muted/40">
          <ProjectMark color={color} logoPath={logoPath} size="lg" className={logoPath ? "size-10" : "size-5"} />
        </span>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(event) => void send(event.target.files?.[0])}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="rounded-md border px-3 py-1.5 hover:bg-muted disabled:opacity-60"
        >
          {busy ? strings.sending : logoPath ? strings.change : strings.upload}
        </button>
        {logoPath && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove()}
            className="rounded-md px-3 py-1.5 text-destructive hover:bg-destructive/10 disabled:opacity-60"
          >
            {strings.remove}
          </button>
        )}
      </div>
      <p className="text-muted-foreground">{strings.hint}</p>
      {message && (
        <p role={message.error ? "alert" : "status"} className={message.error ? "text-destructive" : "text-green-700 dark:text-green-400"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
