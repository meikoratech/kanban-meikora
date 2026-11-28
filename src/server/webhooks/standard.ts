/**
 * Assinatura Standard Webhooks (https://www.standardwebhooks.com), usada pelo hook de
 * e-mail do Supabase Auth e pelo webhook do MillionSend. Conteudo assinado:
 * `{webhook-id}.{webhook-timestamp}.{corpo}`, HMAC-SHA256 em base64, no cabecalho
 * `webhook-signature` como `v1,<assinatura>` (pode vir mais de uma, separadas por espaco).
 * Usa so WebCrypto, que existe no Workers e no Node.
 */

const TOLERANCE_SECONDS = 5 * 60;

export type WebhookHeaders = { id: string; timestamp: string; signature: string };

export function readWebhookHeaders(headers: Headers): WebhookHeaders | null {
  const id = headers.get("webhook-id") ?? headers.get("svix-id");
  const timestamp = headers.get("webhook-timestamp") ?? headers.get("svix-timestamp");
  const signature = headers.get("webhook-signature") ?? headers.get("svix-signature");
  return id && timestamp && signature ? { id, timestamp, signature } : null;
}

/** Aceita `v1,whsec_<base64>` (Supabase), `whsec_<base64>` (MillionSend) ou so o base64. */
function secretBytes(secret: string): Uint8Array<ArrayBuffer> | null {
  const raw = secret.trim().replace(/^v1,/, "").replace(/^whsec_/, "");
  try {
    const binary = atob(raw);
    if (binary.length < 16) return null;
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signWebhook(secret: string, id: string, timestamp: string, body: string): Promise<string> {
  const bytes = secretBytes(secret);
  if (!bytes) throw new Error("segredo de webhook invalido");
  const key = await crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`));
  return btoa(String.fromCharCode(...new Uint8Array(mac)));
}

export async function verifyWebhook(
  secret: string | undefined,
  headers: WebhookHeaders | null,
  body: string,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!secret || !headers || !secretBytes(secret)) return false;
  const timestamp = Number(headers.timestamp);
  if (!Number.isInteger(timestamp) || Math.abs(nowMs / 1000 - timestamp) > TOLERANCE_SECONDS) return false;

  const expected = await signWebhook(secret, headers.id, headers.timestamp, body);
  return headers.signature
    .split(" ")
    .map((part) => part.split(","))
    .some(([version, signature]) => version === "v1" && signature !== undefined && constantTimeEqual(signature, expected));
}
