import { recordEmailEvent } from "@/server/services/email-events";
import { createAdminClient } from "@/server/supabase/admin";
import { allowRequest, clientIp, tooManyRequests } from "@/server/rate-limit";
import { readWebhookHeaders, verifyWebhook } from "@/server/webhooks/standard";

/**
 * Webhook de entregabilidade do MillionSend: bounce, reclamacao, falha e supressao.
 * Assinado com Standard Webhooks (`MILLIONSEND_WEBHOOK_SECRET`). O MillionSend ja
 * suprime sozinho o endereco com hard bounce ou reclamacao; aqui o evento so fica
 * registrado em `email_events` para aparecer no log de e-mails.
 */
export async function POST(req: Request) {
  if (!(await allowRequest("WEBHOOK_RATE_LIMIT", `millionsend:${clientIp(req.headers)}`))) return tooManyRequests();

  const body = await req.text();
  const headers = readWebhookHeaders(req.headers);
  if (!(await verifyWebhook(process.env.MILLIONSEND_WEBHOOK_SECRET, headers, body))) {
    return new Response("unauthorized", { status: 401 });
  }

  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return new Response("invalid body", { status: 400 });
  }

  const result = await recordEmailEvent(createAdminClient(), { webhookId: headers!.id, event });
  if (!result.ok) {
    // 400 nao adianta repetir; erro do banco volta 500 e o MillionSend tenta de novo.
    return new Response(result.error, { status: result.error === "invalid" ? 400 : 500 });
  }
  return Response.json(result.data);
}
