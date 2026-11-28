import { z } from "zod";
import { InvalidEmailError, type RenderedEmail } from "@/server/email/render";
import type { OutgoingEmail } from "@/server/email/provider";
import type { Db } from "./db";

export type EmailQueueDeps = {
  render: (template: string, payload: unknown) => Promise<RenderedEmail>;
  send: (email: OutgoingEmail) => Promise<{ id: string }>;
  now?: () => Date;
};

export type EmailQueueResult = { claimed: number; sent: number; failed: number; skipped: number };

const input = z.object({ limit: z.number().int().min(1).max(50).default(20) });
const ELIGIBLE = ["pending", "failed", "sending"] as const;
const MAX_ATTEMPTS = 5;
const CONCURRENCY = 5;

/** Codigo e mensagem do Supabase. Erro de chave (401) vem sem codigo do Postgres. */
const describe = (error: { code?: string; message?: string }) =>
  [error.code, error.message].filter(Boolean).join(" ") || "erro desconhecido";

/**
 * Envia o que esta na fila. `db` e o cliente da service role (so o Worker chama).
 *
 * Reserva sem funcao no banco: o update so pega a linha se ela ainda estiver elegivel
 * (`next_attempt_at <= agora`), e o trigger da fila poe `next_attempt_at` 10 minutos
 * a frente ao reservar. Duas chamadas ao mesmo tempo esperam o lock da linha, e a
 * segunda reavalia o filtro e nao a pega. A chave de idempotencia (id da linha) faz
 * o provedor ignorar um reenvio se a marcacao de "enviado" se perder.
 */
export async function processEmailQueue(
  db: Db,
  rawInput: unknown,
  deps: EmailQueueDeps,
): Promise<EmailQueueResult> {
  const { limit } = input.parse(rawInput ?? {});
  const now = (deps.now ?? (() => new Date()))().toISOString();
  const result: EmailQueueResult = { claimed: 0, sent: 0, failed: 0, skipped: 0 };

  const { data: candidates, error: listError } = await db
    .from("email_outbox")
    .select("id")
    .in("status", ELIGIBLE)
    .lt("attempts", MAX_ATTEMPTS)
    .lte("next_attempt_at", now)
    .order("created_at")
    .limit(limit);
  if (listError) throw new Error(`Falha ao ler a fila: ${describe(listError)}`);
  if (!candidates.length) return result;

  const { data: jobs, error: claimError } = await db
    .from("email_outbox")
    .update({ status: "sending" })
    .in(
      "id",
      candidates.map((row) => row.id),
    )
    .in("status", ELIGIBLE)
    .lt("attempts", MAX_ATTEMPTS)
    .lte("next_attempt_at", now)
    .select("id, to_email, template, payload");
  if (claimError) throw new Error(`Falha ao reservar a fila: ${describe(claimError)}`);
  result.claimed = jobs.length;

  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    await Promise.all(
      jobs.slice(i, i + CONCURRENCY).map(async (job) => {
        try {
          const email = await deps.render(job.template, job.payload);
          const { id } = await deps.send({ to: job.to_email, ...email, idempotencyKey: job.id });
          const { error } = await db.from("email_outbox").update({ status: "sent", provider_id: id }).eq("id", job.id);
          // O e-mail saiu. Se a marcacao falhar, a linha volta em 10 minutos e o
          // provedor reconhece a chave de idempotencia.
          if (error) console.error("E-mail enviado, mas nao marcado:", job.id, error.code);
          result.sent += 1;
        } catch (cause) {
          const invalid = cause instanceof InvalidEmailError;
          const message = cause instanceof Error ? cause.message : String(cause);
          const { error } = await db
            .from("email_outbox")
            .update({ status: invalid ? "skipped" : "failed", last_error: message })
            .eq("id", job.id);
          if (error) console.error("Falha ao marcar o e-mail:", job.id, error.code);
          if (invalid) result.skipped += 1;
          else result.failed += 1;
        }
      }),
    );
  }
  return result;
}
