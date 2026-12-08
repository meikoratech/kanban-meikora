import { createClient } from "@/lib/supabase/browser";

/**
 * URL assinada de um anexo do bucket privado `attachments`, pedida com o token da
 * pessoa: a policy do bucket decide quem ve. Fica fora do editor para o board usar
 * na capa do card sem carregar o Tiptap.
 */

const SIGNED_SECONDS = 60 * 60;

const cache = new Map<string, { url: string; expires: number }>();

export async function signedAttachmentUrl(path: string): Promise<string | null> {
  const hit = cache.get(path);
  if (hit && hit.expires > Date.now()) return hit.url;
  const { data, error } = await createClient().storage.from("attachments").createSignedUrl(path, SIGNED_SECONDS);
  if (error || !data) return null;
  cache.set(path, { url: data.signedUrl, expires: Date.now() + (SIGNED_SECONDS - 120) * 1000 });
  return data.signedUrl;
}
