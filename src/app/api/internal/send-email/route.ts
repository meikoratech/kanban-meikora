import { timingSafeEqual } from "node:crypto";
import { isEmailConfigured, sendEmail } from "@/server/email/provider";
import { renderEmail } from "@/server/email/render";
import { processEmailQueue } from "@/server/services/email-queue";
import { createAdminClient } from "@/server/supabase/admin";

function isAuthorized(received: string | null): boolean {
  const expected = process.env.EMAIL_WEBHOOK_SECRET;
  if (!expected || !received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Chamado pelo banco (pg_net) a cada insert na fila e pelo cron de cada minuto,
 * com o segredo do Vault no cabecalho. Sem provedor configurado, nao reserva nada:
 * as linhas esperam na fila (e expiram em dois dias).
 */
export async function POST(req: Request) {
  if (!isAuthorized(req.headers.get("x-webhook-secret"))) {
    return new Response("unauthorized", { status: 401 });
  }
  if (!isEmailConfigured()) {
    return Response.json({ error: "provedor de e-mail não configurado" }, { status: 503 });
  }

  const appUrl = process.env.APP_URL ?? new URL(req.url).origin;
  const result = await processEmailQueue(createAdminClient(), {}, {
    render: (template, payload) => renderEmail(template, payload, appUrl),
    send: sendEmail,
  });
  return Response.json(result);
}
