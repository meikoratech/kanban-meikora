import { createHash, randomBytes } from "node:crypto";
import { type Browser, expect, type Page } from "@playwright/test";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const MAILPIT_URL = "http://127.0.0.1:54324";
export const PASSWORD = "senha-local-123";

export const people = {
  dono: { email: "dono@kanban.test", name: "Dona Local" },
  membro: { email: "membro@kanban.test", name: "Membro Local" },
  fora: { email: "fora@kanban.test", name: "Fora do Projeto" },
};

/** Sufixo unico por execucao: o banco local nao e zerado entre rodadas na maquina. */
export const unique = () => `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;

export async function login(page: Page, email: string, password = PASSWORD, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export async function newSession(browser: Browser, email: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, email);
  return { context, page };
}

type MailpitMessage = { ID: string; Subject: string; To: { Address: string }[] };

/** Espera o e-mail chegar ao Mailpit e devolve o link que casa com `pattern`. */
export async function linkFromEmail(to: string, pattern: RegExp): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const list = (await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`).then((r) =>
      r.json(),
    )) as { messages: MailpitMessage[] };
    for (const message of list.messages ?? []) {
      const full = (await fetch(`${MAILPIT_URL}/api/v1/message/${message.ID}`).then((r) => r.json())) as { HTML: string };
      const match = full.HTML.replace(/&amp;/g, "&").match(pattern);
      if (match) return match[0];
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Nenhum e-mail para ${to} com ${pattern}`);
}

/**
 * Token OAuth de verdade, como o do Claude: registra um cliente, aprova a autorizacao
 * com a conta e troca o codigo (o mesmo fluxo de scripts/mcp-local-token.ts).
 */
export async function mcpToken(email: string): Promise<string> {
  const headers = { "Content-Type": "application/json", apikey: SUPABASE_KEY };
  const redirectUri = "http://127.0.0.1:9/callback";
  const client = await fetch(`${SUPABASE_URL}/auth/v1/oauth/clients/register`, {
    method: "POST",
    headers,
    body: JSON.stringify({ client_name: "E2E", redirect_uris: [redirectUri], token_endpoint_auth_method: "none" }),
  }).then((r) => r.json());

  const verifier = randomBytes(32).toString("base64url");
  const authorize = new URL(`${SUPABASE_URL}/auth/v1/oauth/authorize`);
  authorize.search = new URLSearchParams({
    response_type: "code",
    client_id: client.client_id,
    redirect_uri: redirectUri,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  const redirect = await fetch(authorize, { redirect: "manual", headers: { apikey: SUPABASE_KEY } });
  const authorizationId = new URL(redirect.headers.get("location") ?? "").searchParams.get("authorization_id");

  const session = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password: PASSWORD }),
  }).then((r) => r.json());
  const auth = { ...headers, Authorization: `Bearer ${session.access_token}` };
  await fetch(`${SUPABASE_URL}/auth/v1/oauth/authorizations/${authorizationId}`, { headers: auth });
  const approved = await fetch(`${SUPABASE_URL}/auth/v1/oauth/authorizations/${authorizationId}/consent`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ action: "approve" }),
  }).then((r) => r.json());
  const code = new URL(approved.redirect_url).searchParams.get("code") ?? "";

  const tokens = await fetch(`${SUPABASE_URL}/auth/v1/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", apikey: SUPABASE_KEY },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: client.client_id, code_verifier: verifier }),
  }).then((r) => r.json());
  if (!tokens.access_token) throw new Error(`Sem token do OAuth: ${JSON.stringify(tokens)}`);
  return tokens.access_token;
}

/** Chama uma tool do MCP e devolve o texto da resposta (JSON da tool ou a mensagem de erro). */
export async function callTool(baseURL: string, token: string, name: string, args: Record<string, unknown> = {}) {
  const response = await fetch(`${baseURL}/api/mcp`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const raw = await response.text();
  const json = raw.includes("data:") ? raw.split("\n").find((line) => line.startsWith("data:"))!.slice(5) : raw;
  const result = JSON.parse(json).result as { content: { text: string }[]; isError?: boolean };
  return { text: result.content[0].text, isError: Boolean(result.isError) };
}
