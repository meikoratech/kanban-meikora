"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlarmClock, Bell, Check, CheckCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { markNotificationsAction } from "@/app/(app)/actions";
import { t } from "@/lib/strings-pt";
import { createClient } from "@/lib/supabase/browser";
import { addDays, daysUntil, todayIso } from "@/lib/dates";
import { listMyDeadlines, listNotifications, type DeadlineItem, type NotificationItem } from "@/lib/tasks/queries";
import { cn } from "@/lib/utils";

const strings = t.notifications;
const KEY = ["notifications"] as const;
const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

type Data = Awaited<ReturnType<typeof listNotifications>>;

function useNotifications() {
  const db = createClient();
  return useQuery({ queryKey: KEY, queryFn: () => listNotifications(db), staleTime: 60_000 });
}

/**
 * Um canal por aba, montado uma vez no layout. O evento so invalida: a leitura passa
 * de novo pela RLS, e o Realtime so entrega a quem a policy de select deixa ver.
 */
export function NotificationsRealtime({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const db = createClient();
    let connectedBefore = false;
    const refresh = () => void queryClient.invalidateQueries({ queryKey: KEY });
    const channel = db
      .channel(`notifications:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, refresh)
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (connectedBefore) refresh();
        connectedBefore = true;
      });
    return () => void db.removeChannel(channel);
  }, [queryClient, userId]);
  return null;
}

/** Minhas tasks que vencem ate amanha ou atrasaram. Volta a ler ao abrir o sino. */
function useDeadlines(userId: string) {
  const db = createClient();
  return useQuery({
    queryKey: ["deadlines", userId],
    queryFn: () => listMyDeadlines(db, userId, addDays(todayIso(), 1)),
    staleTime: 5 * 60_000,
  });
}

/** "vence hoje", "vence amanha", "atrasada ha N dias", relativo a `today`. */
export function dueLabel(dueDate: string, today: string): string {
  const days = daysUntil(dueDate, today);
  if (days < 0) return strings.lateBy(-days);
  if (days === 0) return strings.dueToday;
  if (days === 1) return strings.dueTomorrow;
  return strings.dueIn(days);
}

const REMINDERS = new Set(["due_soon", "overdue"]);

function describe(item: NotificationItem) {
  const payload = (item.payload ?? {}) as { state?: string; excerpt?: string; due_date?: string; days_late?: number };
  if (REMINDERS.has(item.type)) {
    // O lembrete fala do dia em que nasceu, nao de hoje.
    const sent = todayIso(new Date(item.created_at));
    const what =
      item.type === "overdue" && payload.days_late
        ? strings.lateBy(payload.days_late)
        : payload.due_date
          ? dueLabel(payload.due_date, sent)
          : (strings.types[item.type] ?? item.type);
    return { reminder: true, what, state: null, excerpt: undefined };
  }
  const what = strings.types[item.type] ?? item.type;
  return { reminder: false, what, state: item.type === "state_changed" && payload.state ? strings.stateTo(payload.state) : null, excerpt: payload.excerpt };
}

function DeadlineRow({ task, today, onOpen }: { task: DeadlineItem; today: string; onOpen: () => void }) {
  const days = daysUntil(task.due_date as string, today);
  return (
    <li>
      <Link
        href={`/p/${task.projects.identifier}/tasks/${task.sequence_id}`}
        prefetch={false}
        onClick={onOpen}
        className="flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-muted"
      >
        <span className="shrink-0 font-medium text-muted-foreground">{`${task.projects.identifier}-${task.sequence_id}`}</span>
        <span className="min-w-0 flex-1 truncate">{task.title}</span>
        <span className={cn("shrink-0 font-medium", days < 0 ? "text-destructive" : "text-amber-600 dark:text-amber-400")}>
          {dueLabel(task.due_date as string, today)}
        </span>
      </Link>
    </li>
  );
}

export function NotificationBell({ userId, className, align = "left" }: { userId: string; className?: string; align?: "left" | "right" }) {
  const notifications = useNotifications();
  const deadlines = useDeadlines(userId);
  const deadlineList = deadlines.data ?? [];
  const today = todayIso();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const unread = notifications.data?.unread ?? 0;

  const refetchDeadlines = deadlines.refetch;
  useEffect(() => {
    if (open) void refetchDeadlines();
  }, [open, refetchDeadlines]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  /** Aplica na hora e confirma no servidor. A RLS so deixa mexer nas proprias. */
  function mark(input: { ids: string[]; read: boolean } | { all: true }) {
    const now = new Date().toISOString();
    queryClient.setQueryData<Data>(KEY, (old) => {
      if (!old) return old;
      const hit = (item: NotificationItem) => "all" in input || input.ids.includes(item.id);
      const read = "all" in input ? true : input.read;
      const items = old.items.map((item) => (hit(item) ? { ...item, read_at: read ? (item.read_at ?? now) : null } : item));
      const changed = old.items.filter((item) => hit(item) && Boolean(item.read_at) !== read).length;
      return { items, unread: Math.max(0, old.unread + (read ? -changed : changed)) };
    });
    void markNotificationsAction(input).finally(() => queryClient.invalidateQueries({ queryKey: KEY }));
  }

  const items = (notifications.data?.items ?? []).filter((item) => !onlyUnread || !item.read_at);

  return (
    <div ref={root} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          unread > 0
            ? strings.bellUnread(unread)
            : deadlineList.length > 0
              ? `${strings.bell}, ${strings.bellDeadlines(deadlineList.length)}`
              : strings.bell
        }
        title={strings.bell}
        className="relative flex size-8 items-center justify-center rounded-md hover:bg-sidebar-accent"
      >
        <Bell className="size-4" aria-hidden />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
        {unread === 0 && deadlineList.length > 0 && (
          <span aria-hidden className="absolute top-0.5 right-0.5 size-2 rounded-full bg-amber-500 ring-2 ring-sidebar" />
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={strings.title}
          className={cn("absolute top-9 z-40 flex", align === "left" ? "left-0" : "right-0", " max-h-[70dvh] w-80 max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-lg")}
        >
          <div className="flex items-center gap-2 border-b px-3 py-2 text-sm">
            <span className="font-semibold">{strings.title}</span>
            <label className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
              <input type="checkbox" checked={onlyUnread} onChange={(event) => setOnlyUnread(event.target.checked)} />
              {strings.onlyUnread}
            </label>
            <button
              type="button"
              onClick={() => mark({ all: true })}
              disabled={unread === 0}
              aria-label={strings.markAll}
              title={strings.markAll}
              className="flex size-7 items-center justify-center rounded hover:bg-muted disabled:opacity-40"
            >
              <CheckCheck className="size-4" aria-hidden />
            </button>
          </div>
          {deadlineList.length > 0 && (
            <section aria-label={strings.deadlines} className="border-b bg-amber-500/5">
              <p className="flex items-center gap-1.5 px-3 pt-2 pb-1 text-xs font-semibold">
                <AlarmClock className="size-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
                {strings.deadlinesHint(deadlineList.length)}
              </p>
              <ul className="max-h-40 overflow-y-auto pb-1">
                {deadlineList.map((task) => (
                  <DeadlineRow key={task.id} task={task} today={today} onOpen={() => setOpen(false)} />
                ))}
              </ul>
            </section>
          )}
          {notifications.isError && <p className="p-3 text-sm">{strings.loadError}</p>}
          {notifications.isPending && <p className="p-3 text-sm text-muted-foreground">{t.common.loading}</p>}
          {notifications.data && items.length === 0 && <p className="p-3 text-sm text-muted-foreground">{strings.empty}</p>}
          <ul className="divide-y overflow-y-auto">
            {items.map((item) => {
              const { reminder, what, state, excerpt } = describe(item);
              const task = item.tasks;
              const ref = task?.projects ? `${task.projects.identifier}-${task.sequence_id}` : null;
              const actor = item.actor?.full_name || item.actor?.email || t.tasks.detail.unknownPerson;
              const body = (
                <>
                  {reminder ? (
                    <p className="text-xs">
                      <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                        <AlarmClock className="size-3" aria-hidden />
                        {strings.reminder}:
                      </span>{" "}
                      {ref ? (
                        <span className="font-medium">
                          {ref} {task?.title}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{strings.unavailable}</span>
                      )}{" "}
                      {what}
                    </p>
                  ) : (
                    <p className="text-xs">
                      <span className="font-medium">{actor}</span> {what}{" "}
                      {ref ? (
                        <span className="font-medium">
                          {ref} {task?.title}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{strings.unavailable}</span>
                      )}
                      {state && <> {state}</>}
                    </p>
                  )}
                  {/* Sem acesso a task, o trecho do comentario nao aparece. */}
                  {ref && excerpt && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{excerpt}</p>}
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{dateFormat.format(new Date(item.created_at))}</p>
                </>
              );
              return (
                <li key={item.id} className={cn("flex items-start gap-1 px-3 py-2", !item.read_at && "bg-accent/40")}>
                  {!item.read_at && <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-sky-500" />}
                  {ref && task?.projects ? (
                    <Link
                      href={`/p/${task.projects.identifier}/tasks/${task.sequence_id}`}
                      prefetch={false}
                      onClick={() => {
                        if (!item.read_at) mark({ ids: [item.id], read: true });
                        setOpen(false);
                      }}
                      className="min-w-0 flex-1 hover:underline"
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className="min-w-0 flex-1">{body}</div>
                  )}
                  <button
                    type="button"
                    onClick={() => mark({ ids: [item.id], read: !item.read_at })}
                    aria-label={item.read_at ? strings.markUnread : strings.markRead}
                    title={item.read_at ? strings.markUnread : strings.markRead}
                    className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted"
                  >
                    <Check className={cn("size-3.5", item.read_at && "opacity-40")} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
