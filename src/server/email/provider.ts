import { MillionSend } from "millionsend";

export type OutgoingEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
};

/**
 * Unico arquivo que conhece o provedor de e-mail. Em producao, MillionSend. No ambiente
 * local, `MAILPIT_URL` manda para o Mailpit do Supabase (http://127.0.0.1:54324), que
 * nao entrega a ninguem: nunca configure essa variavel em producao.
 */
export function isEmailConfigured(): boolean {
  if (!process.env.EMAIL_FROM) return false;
  return Boolean(process.env.MAILPIT_URL || process.env.MILLIONSEND_API_KEY);
}

/** Lanca erro para o worker reagendar. */
export async function sendEmail(email: OutgoingEmail): Promise<{ id: string }> {
  const from = process.env.EMAIL_FROM;
  if (!from) throw new Error("EMAIL_FROM não configurado");
  if (process.env.MAILPIT_URL) return sendToMailpit(process.env.MAILPIT_URL, from, email);

  const { idempotencyKey, ...message } = email;
  const client = new MillionSend(process.env.MILLIONSEND_API_KEY);
  const { data, error } = await client.emails.send(
    { from, ...message },
    idempotencyKey ? { idempotencyKey } : undefined,
  );
  if (error) throw new Error(`${error.name}: ${error.message}`);
  return { id: data.id };
}

function parseAddress(value: string): { Email: string; Name?: string } {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(value);
  return match ? { Name: match[1].replace(/^"|"$/g, ""), Email: match[2] } : { Email: value.trim() };
}

async function sendToMailpit(baseUrl: string, from: string, email: OutgoingEmail): Promise<{ id: string }> {
  const response = await fetch(`${baseUrl}/api/v1/send`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      From: parseAddress(from),
      To: [parseAddress(email.to)],
      Subject: email.subject,
      HTML: email.html,
      Text: email.text,
      Headers: email.idempotencyKey ? { "X-Idempotency-Key": email.idempotencyKey } : undefined,
    }),
  });
  if (!response.ok) throw new Error(`mailpit_${response.status}: ${await response.text()}`);
  const body = (await response.json()) as { ID: string };
  return { id: body.ID };
}
