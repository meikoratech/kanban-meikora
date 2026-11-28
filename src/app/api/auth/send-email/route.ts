import { z } from "zod";
import { isEmailConfigured, sendEmail } from "@/server/email/provider";
import { InvalidEmailError, renderAuthEmail } from "@/server/email/render";
import { allowRequest, clientIp, tooManyRequests } from "@/server/rate-limit";
import { readWebhookHeaders, verifyWebhook } from "@/server/webhooks/standard";

const payload = z.object({
  user: z.object({ email: z.string().email() }),
  email_data: z.unknown(),
});

function hookError(status: number, message: string) {
  return Response.json({ error: { http_code: status, message } }, { status });
}

/**
 * Hook `send_email` do Supabase Auth: o Auth chama esta rota no lugar do SMTP para o
 * convite e a recuperacao de senha, e o e-mail sai pelo mesmo provedor das tasks.
 * A assinatura (Standard Webhooks) usa o segredo `SEND_EMAIL_HOOK_SECRET`, o mesmo do
 * `[auth.hook.send_email]` de producao. Um erro aqui volta para quem pediu o convite.
 */
export async function POST(req: Request) {
  if (!(await allowRequest("WEBHOOK_RATE_LIMIT", `auth-hook:${clientIp(req.headers)}`))) return tooManyRequests();

  const body = await req.text();
  if (!(await verifyWebhook(process.env.SEND_EMAIL_HOOK_SECRET, readWebhookHeaders(req.headers), body))) {
    return hookError(401, "assinatura inválida");
  }
  if (!isEmailConfigured()) return hookError(503, "provedor de e-mail não configurado");

  let parsed;
  try {
    parsed = payload.safeParse(JSON.parse(body));
  } catch {
    return hookError(400, "corpo inválido");
  }
  if (!parsed.success) return hookError(400, "corpo inválido");

  const appUrl = process.env.APP_URL ?? new URL(req.url).origin;
  try {
    const email = await renderAuthEmail(parsed.data.email_data, appUrl);
    if (!email) return Response.json({});
    // O webhook-id serve de chave de idempotencia: uma nova tentativa do Auth nao duplica.
    await sendEmail({ to: parsed.data.user.email, ...email, idempotencyKey: readWebhookHeaders(req.headers)?.id });
    return Response.json({});
  } catch (error) {
    if (error instanceof InvalidEmailError) return hookError(400, error.message);
    console.error("auth send-email", error);
    return hookError(502, "não foi possível enviar o e-mail");
  }
}
