"use client";

import { FileText, Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";
import { t } from "@/lib/strings-pt";
import type { TaskHistory } from "@/lib/tasks/queries";
import { useProject } from "./project-context";
import { openAttachment, type UploadOutcome } from "./use-project-data";

const strings = t.tasks.detail.attachments;
const MAX_BYTES = 25 * 1024 * 1024;

type Attachment = TaskHistory["attachments"][number];

const sizeFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
export function formatBytes(bytes: number | null) {
  if (bytes === null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${sizeFormat.format(bytes / 1024)} KB`;
  return `${sizeFormat.format(bytes / 1024 / 1024)} MB`;
}

export function TaskAttachments({
  attachments,
  editable,
  onUpload,
  onRemove,
}: {
  attachments: Attachment[];
  editable: boolean;
  onUpload: (file: File) => Promise<UploadOutcome>;
  onRemove: (id: string) => Promise<UploadOutcome>;
}) {
  const { notify } = useProject();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string[]>([]);

  async function send(files: FileList | null) {
    for (const file of Array.from(files ?? [])) {
      if (file.size > MAX_BYTES) {
        notify({ text: strings.tooBig(file.name) });
        continue;
      }
      setUploading((current) => [...current, file.name]);
      const outcome = await onUpload(file);
      setUploading((current) => current.filter((name) => name !== file.name));
      if (outcome !== "ok") notify({ text: strings.failed(file.name) });
    }
  }

  return (
    <section
      className="space-y-1.5"
      onDragOver={(event) => {
        if (editable) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!editable) return;
        event.preventDefault();
        void send(event.dataTransfer.files);
      }}
    >
      <h3 className="flex items-center gap-2 text-xs font-medium">
        {strings.title}
        {editable && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 font-normal text-muted-foreground hover:bg-muted"
          >
            <Paperclip className="size-3.5" aria-hidden />
            {strings.add}
          </button>
        )}
      </h3>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          void send(event.target.files);
          event.target.value = "";
        }}
      />
      {attachments.length === 0 && uploading.length === 0 && (
        <p className="text-xs text-muted-foreground">{strings.none}</p>
      )}
      {(attachments.length > 0 || uploading.length > 0) && (
        <ul className="divide-y rounded-md border text-sm">
          {attachments.map((file) => (
            <li key={file.id} className="flex items-center gap-2 px-2 py-1.5">
              <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <button
                type="button"
                onClick={() => {
                  void openAttachment(file.storage_path, file.file_name).then((ok) => {
                    if (!ok) notify({ text: strings.openError });
                  });
                }}
                aria-label={strings.open(file.file_name)}
                className="min-w-0 flex-1 truncate text-left hover:underline"
              >
                {file.file_name}
              </button>
              <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(file.size_bytes)}</span>
              {editable && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(strings.removeConfirm(file.file_name))) void onRemove(file.id);
                  }}
                  aria-label={strings.remove(file.file_name)}
                  title={strings.remove(file.file_name)}
                  className="flex size-6 shrink-0 items-center justify-center rounded hover:bg-muted"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              )}
            </li>
          ))}
          {uploading.map((name) => (
            <li key={`up-${name}`} aria-live="polite" className="px-2 py-1.5 text-xs text-muted-foreground">
              {strings.uploading(name)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
