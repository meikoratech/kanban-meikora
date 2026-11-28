/**
 * Token OAuth de verdade (com client_id) para testar o MCP local sem navegador: registra
 * um cliente, abre a autorização, entra com a conta do seed e aprova. Só funciona no
 * Supabase local, e nunca aponte isto para produção.
 *
 *   npm run mcp:token -- dono@kanban.test
 */
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  throw new Error("Este script só roda contra o Supabase local.");
}
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const email = process.argv[2] ?? "dono@kanban.test";
const redirectUri = "http://127.0.0.1:9/callback";

const registered = await fetch(`${url}/auth/v1/oauth/clients/register`, {
  method: "POST",
  headers: { "Content-Type": "application/json", apikey: key },
  body: JSON.stringify({ client_name: "Teste local", redirect_uris: [redirectUri], token_endpoint_auth_method: "none" }),
}).then((response) => response.json());

const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const authorize = new URL(`${url}/auth/v1/oauth/authorize`);
authorize.search = new URLSearchParams({
  response_type: "code",
  client_id: registered.client_id,
  redirect_uri: redirectUri,
  code_challenge: challenge,
  code_challenge_method: "S256",
}).toString();
const redirect = await fetch(authorize, { redirect: "manual", headers: { apikey: key } });
const authorizationId = new URL(redirect.headers.get("location") ?? "").searchParams.get("authorization_id");
if (!authorizationId) throw new Error("O Auth não devolveu a autorização.");

const supabase = createClient(url, key, { auth: { persistSession: false } });
const login = await supabase.auth.signInWithPassword({ email, password: "senha-local-123" });
if (login.error) throw login.error;
// O Auth so liga a autorizacao a pessoa quando a tela de consentimento le os detalhes.
const details = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
if (details.error) throw details.error;
const approved = await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true });
if (approved.error) throw approved.error;
const code = new URL(approved.data.redirect_url).searchParams.get("code") ?? "";

const tokens = await fetch(`${url}/auth/v1/oauth/token`, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded", apikey: key },
  body: new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: registered.client_id,
    code_verifier: verifier,
  }),
}).then((response) => response.json());
if (!tokens.access_token) throw new Error(`Sem token: ${JSON.stringify(tokens.error ?? tokens)}`);
process.stdout.write(tokens.access_token);
