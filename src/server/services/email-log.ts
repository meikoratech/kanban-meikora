import { z } from "zod";
import type { Database } from "@/types/database";
import type { Db } from "./db";
import { dbFailure, fail, type ServiceResult } from "./result";

type EmailStatus = Database["public"]["Enums"]["email_status"];

export type EmailLogEntry = {
  id: string;
  toEmail: string;
  template: string;
  identifier: string | null;
  title: string | null;
  status: EmailStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  sentAt: string | null;
  nextAttemptAt: string;
};

const input = z.object({
  filter: z.enum(["problems", "all"]).default("problems"),
  limit: z.number().int().min(1).max(200).default(100),
});

/**
 * E-mails mais recentes. A RLS entrega os da propria pessoa e, para dono e admin do
 * workspace, os de todo mundo. "problems" mostra o que ainda nao saiu: na fila,
 * tentando de novo, esgotado ou descartado.
 */
export async function listEmailLog(db: Db, rawInput: unknown): Promise<ServiceResult<EmailLogEntry[]>> {
  const parsed = input.safeParse(rawInput ?? {});
  if (!parsed.success) return fail("invalid");

  let query = db
    .from("email_outbox")
    .select("id, to_email, template, payload, status, attempts, last_error, created_at, sent_at, next_attempt_at")
    .order("created_at", { ascending: false })
    .limit(parsed.data.limit);
  if (parsed.data.filter === "problems") {
    query = query.neq("status", "sent");
  }
  const { data, error } = await query;
  if (error) return dbFailure(error, "ler o log de e-mails");

  return {
    ok: true,
    data: data.map((row) => {
      const payload = (row.payload ?? {}) as { identifier?: unknown; title?: unknown };
      return {
        id: row.id,
        toEmail: row.to_email,
        template: row.template,
        identifier: typeof payload.identifier === "string" ? payload.identifier : null,
        title: typeof payload.title === "string" ? payload.title : null,
        status: row.status,
        attempts: row.attempts,
        lastError: row.last_error,
        createdAt: row.created_at,
        sentAt: row.sent_at,
        nextAttemptAt: row.next_attempt_at,
      };
    }),
  };
}
