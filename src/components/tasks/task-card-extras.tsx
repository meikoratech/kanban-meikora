"use client";

import { useQuery } from "@tanstack/react-query";
import { MessageSquare, AlignLeft } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { signedAttachmentUrl } from "@/lib/editor/signed-url";
import { t } from "@/lib/strings-pt";
import { createClient } from "@/lib/supabase/browser";
import { plainExcerpt } from "@/lib/tasks/excerpt";
import { getTaskPreview } from "@/lib/tasks/queries";

const strings = t.tasks.board;
const SIGNED_STALE = 50 * 60_000;
const HOVER_DELAY = 650;
const PREVIEW_WIDTH = 288;

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

/** Primeira imagem anexada da descricao, no topo do card. A URL e assinada com o token da pessoa. */
export function CardCover({ path, title }: { path: string; title: string }) {
  const url = useQuery({
    queryKey: ["attachment-url", path],
    queryFn: () => signedAttachmentUrl(path),
    staleTime: SIGNED_STALE,
    gcTime: SIGNED_STALE,
  });
  const [failed, setFailed] = useState(false);
  if (failed || url.data === null) return null;
  return (
    <div className="-mx-3 -mt-3 mb-1 h-32 overflow-hidden rounded-t-lg bg-muted">
      {url.data && (
        // eslint-disable-next-line @next/next/no-img-element -- URL assinada do Storage, sem otimizacao do Next.
        <img
          src={url.data}
          alt={strings.cover(title)}
          loading="lazy"
          draggable={false}
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      )}
    </div>
  );
}

type Anchor = { top: number; left: number };

/**
 * Previa ao parar o mouse no card: descricao e ultimo comentario. So com mouse
 * (toque e teclado abrem a task), e some ao clicar ou arrastar.
 */
export function useHoverPreview(taskId: string, ref: string, enabled: boolean) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const timer = useRef<number | null>(null);

  const cancel = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setAnchor(null);
  }, []);

  useEffect(() => cancel, [cancel]);

  const onPointerEnter = (event: React.PointerEvent<HTMLElement>) => {
    if (!enabled || event.pointerType !== "mouse" || event.buttons !== 0) return;
    const element = event.currentTarget;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const box = element.getBoundingClientRect();
      const roomRight = window.innerWidth - box.right;
      const left = roomRight > PREVIEW_WIDTH + 16 ? box.right + 8 : Math.max(8, box.left - PREVIEW_WIDTH - 8);
      const top = Math.min(Math.max(8, box.top), window.innerHeight - 240);
      setAnchor({ top, left });
    }, HOVER_DELAY);
  };

  const preview = enabled && anchor ? <PreviewCard taskId={taskId} refLabel={ref} anchor={anchor} /> : null;
  return { preview, handlers: { onPointerEnter, onPointerLeave: cancel, onPointerDown: cancel } };
}

function PreviewCard({ taskId, refLabel, anchor }: { taskId: string; refLabel: string; anchor: Anchor }) {
  const data = useQuery({
    queryKey: ["task-preview", taskId],
    queryFn: () => getTaskPreview(createClient(), taskId),
    staleTime: 30_000,
  });
  const description = plainExcerpt(data.data?.description, 260);
  const comment = data.data?.comment;
  const author = comment?.profiles?.full_name || comment?.profiles?.email || t.tasks.detail.unknownPerson;

  return createPortal(
    <div
      role="tooltip"
      aria-label={strings.preview.label(refLabel)}
      style={{ top: anchor.top, left: anchor.left, width: PREVIEW_WIDTH }}
      className="pointer-events-none fixed z-50 space-y-2.5 rounded-lg border bg-popover p-3 text-xs text-popover-foreground shadow-xl animate-in fade-in-0 zoom-in-95"
    >
      {data.isPending ? (
        <p className="text-muted-foreground">{strings.preview.loading}</p>
      ) : (
        <>
          <section>
            <p className="mb-1 flex items-center gap-1 font-semibold">
              <AlignLeft className="size-3.5 text-muted-foreground" aria-hidden />
              {strings.preview.description}
            </p>
            <p className="line-clamp-6 text-muted-foreground">{description || strings.preview.noDescription}</p>
          </section>
          <section className="border-t pt-2">
            <p className="mb-1 flex items-center gap-1 font-semibold">
              <MessageSquare className="size-3.5 text-muted-foreground" aria-hidden />
              {strings.preview.lastComment}
            </p>
            {comment ? (
              <>
                <p className="line-clamp-4">{plainExcerpt(comment.body_md, 200)}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {author} · {dateFormat.format(new Date(comment.created_at))}
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">{strings.preview.noComments}</p>
            )}
          </section>
        </>
      )}
    </div>,
    document.body,
  );
}
