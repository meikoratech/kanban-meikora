import { z } from "zod";
import type { Db } from "./db";
import { dbFailure, fail, type ServiceResult } from "./result";

export const DELIVERY_EVENT_TYPES = ["email.bounced", "email.complained", "email.failed", "email.suppressed"] as const;
export type DeliveryEventType = (typeof DELIVERY_EVENT_TYPES)[number];

const input = z.object({
  webhookId: z.string().min(1).max(200),
  event: z.object({
    type: z.string(),
    created_at: z.string().datetime({ offset: true }).optional(),
    data: z
      .object({
        email_id: z.string().optional(),
        to: z.union([z.array(z.string()), z.string()]).optional(),
        created_at: z.string().optional(),
        bounce: z.object({ type: z.string().optional(), subType: z.string().optional(), message: z.string().optional() }).passthrough().optional(),
        complaint: z.object({ complaintFeedbackType: z.string().optional() }).passthrough().optional(),
        failed: z.object({ reason: z.string().optional() }).passthrough().optional(),
        suppressed: z.object({ reason: z.string().optional(), message: z.string().optional() }).passthrough().optional(),
      })
      .passthrough(),
  }),
});

type EventData = z.infer<typeof input>["event"]["data"];

/** Resumo curto para o log: tipo do bounce, motivo da falha ou da supressao. */
export function eventDetail(type: DeliveryEventType, data: EventData): string | null {
  const parts =
    type === "email.bounced"
      ? [data.bounce?.type, data.bounce?.subType]
      : type === "email.complained"
        ? [data.complaint?.complaintFeedbackType]
        : type === "email.failed"
          ? [data.failed?.reason]
          : [data.suppressed?.reason];
  const detail = parts.filter(Boolean).join(" / ");
  return detail ? detail.slice(0, 300) : null;
}

/**
 * Grava um evento do webhook do MillionSend. `db` e a service role (so o Worker chama).
 * Outros tipos de evento sao aceitos e ignorados. A entrega repetida (mesmo webhook-id)
 * volta como gravada, porque o MillionSend entrega pelo menos uma vez.
 */
export async function recordEmailEvent(
  db: Db,
  rawInput: unknown,
): Promise<ServiceResult<{ recorded: boolean }>> {
  const parsed = input.safeParse(rawInput);
  if (!parsed.success) return fail("invalid");
  const { webhookId, event } = parsed.data;
  if (!(DELIVERY_EVENT_TYPES as readonly string[]).includes(event.type)) return { ok: true, data: { recorded: false } };

  const type = event.type as DeliveryEventType;
  const to = Array.isArray(event.data.to) ? event.data.to[0] : event.data.to;
  if (!to) return fail("invalid");

  const { error } = await db.from("email_events").insert({
    webhook_id: webhookId,
    type,
    provider_id: event.data.email_id ?? null,
    to_email: to,
    detail: eventDetail(type, event.data),
    occurred_at: event.created_at ?? new Date().toISOString(),
  });
  if (error?.code === "23505") return { ok: true, data: { recorded: true } };
  if (error) return dbFailure(error, "gravar evento de e-mail");
  return { ok: true, data: { recorded: true } };
}

export type EmailEventEntry = {
  id: string;
  type: DeliveryEventType;
  toEmail: string;
  detail: string | null;
  occurredAt: string;
  template: string | null;
};

/** Eventos recentes que a pessoa pode ver (a RLS decide). */
export async function listEmailEvents(db: Db, limit = 50): Promise<ServiceResult<EmailEventEntry[]>> {
  const { data, error } = await db
    .from("email_events")
    .select("id, type, to_email, detail, occurred_at, email_outbox(template)")
    .order("occurred_at", { ascending: false })
    .limit(limit);
  if (error) return dbFailure(error, "ler eventos de e-mail");
  return {
    ok: true,
    data: data.map((row) => ({
      id: row.id,
      type: row.type as DeliveryEventType,
      toEmail: row.to_email,
      detail: row.detail,
      occurredAt: row.occurred_at,
      template: row.email_outbox?.template ?? null,
    })),
  };
}
