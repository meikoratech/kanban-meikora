import { getCloudflareContext } from "@opennextjs/cloudflare";

type Limiter = { limit(options: { key: string }): Promise<{ success: boolean }> };
export type RateLimitName = "WEBHOOK_RATE_LIMIT" | "AUTH_RATE_LIMIT";

/**
 * Limite de taxa do Workers (`ratelimits` no wrangler.jsonc), por chave e por minuto.
 * E aproximado e por local da Cloudflare: serve contra abuso, nao como contagem exata.
 * Sem o binding (`next dev`), deixa passar. O limite do MCP fica no Postgres (`mcp_calls`).
 */
export async function allowRequest(name: RateLimitName, key: string): Promise<boolean> {
  let limiter: Limiter | undefined;
  try {
    limiter = (getCloudflareContext().env as unknown as Record<string, Limiter | undefined>)[name];
  } catch {
    return true;
  }
  if (!limiter) return true;
  try {
    return (await limiter.limit({ key })).success;
  } catch {
    return true;
  }
}

export function clientIp(headers: Headers): string {
  return headers.get("cf-connecting-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

export function tooManyRequests(): Response {
  return new Response("too many requests", { status: 429, headers: { "retry-after": "60" } });
}
