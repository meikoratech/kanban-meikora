/**
 * Cabecalhos de seguranca. A CSP das paginas leva um nonce novo a cada requisicao
 * (`src/proxy.ts`): o Next le o nonce do cabecalho da requisicao e o aplica nos proprios
 * scripts. As rotas de API recebem uma CSP fechada pelo `next.config.ts`.
 */

export function pageCsp(nonce: string, env: { supabaseUrl?: string; dev?: boolean; https?: boolean } = {}): string {
  const supabase = env.supabaseUrl ? new URL(env.supabaseUrl) : null;
  const supabaseOrigin = supabase ? supabase.origin : "";
  const realtime = supabase ? `${supabase.protocol === "https:" ? "wss:" : "ws:"}//${supabase.host}` : "";
  const directives = [
    "default-src 'self'",
    // 'unsafe-eval' so no `next dev`: o React usa eval para montar a pilha de erros.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${env.dev ? " 'unsafe-eval'" : ""}`,
    // Atributos `style` (cor do projeto, dnd-kit, Tiptap) nao aceitam nonce.
    "style-src 'self' 'unsafe-inline'",
    // Imagens da descricao em Markdown podem vir de qualquer endereco https.
    `img-src 'self' blob: data: https: ${supabaseOrigin}`.trim(),
    "font-src 'self'",
    `connect-src 'self' ${supabaseOrigin} ${realtime}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    ...(env.https ? ["upgrade-insecure-requests"] : []),
  ];
  return directives.join("; ");
}

export const API_CSP = "default-src 'none'; frame-ancestors 'none'";

export const COMMON_HEADERS: { key: string; value: string }[] = [
  // Dois anos. O workers.dev ja so atende por https.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Os links de convite e de senha levam o token na URL.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
