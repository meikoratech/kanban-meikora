import { createRemoteJWKSet, jwtVerify } from "jose";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { registerTools } from "@/server/mcp/tools";
import { createUserClient } from "@/server/supabase/user-client";

const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const jwks = createRemoteJWKSet(new URL(`${SUPA}/auth/v1/.well-known/jwks.json`));

const handler = createMcpHandler(
  (server) => registerTools(server, createUserClient),
  {
    serverInfo: { name: "kanban-meikora", version: "0.4.0" },
    // Sem isto, o protocolo 2026-07-28 abre um stream `subscriptions/listen` que fica pendurado
    // no Worker. O aviso nunca sairia: as tools são fixas e cada isolate tem o seu barramento.
    capabilities: { tools: { listChanged: false } },
  },
);

const verifyToken = async (_req: Request, bearer?: string) => {
  if (!bearer) return undefined;
  try {
    const { payload } = await jwtVerify(bearer, jwks, { issuer: `${SUPA}/auth/v1` });
    if (!payload.client_id) return undefined; // aceita so tokens OAuth, nao sessoes comuns
    return {
      token: bearer,
      clientId: String(payload.client_id),
      scopes: [],
      extra: { userId: payload.sub },
    };
  } catch {
    return undefined;
  }
};

const authed = withMcpAuth(handler, verifyToken, {
  required: true,
  resourceMetadataPath: "/.well-known/oauth-protected-resource/api/mcp",
  resourceUrl: process.env.APP_URL,
});

export { authed as GET, authed as POST, authed as DELETE };
