import { z } from "zod";
import type { Db } from "./db";
import { fail, type ServiceResult } from "./result";

export type Connection = { clientId: string; name: string; grantedAt: string };

/** Apps que a pessoa autorizou. So responde a uma sessao da web, com cookie. */
export async function listConnections(db: Db): Promise<ServiceResult<Connection[]>> {
  const { data, error } = await db.auth.oauth.listGrants();
  if (error || !data) {
    console.error("Falha em listar conexões:", error?.code);
    return fail("failed");
  }
  return {
    ok: true,
    data: data.map((grant) => ({
      clientId: grant.client.id,
      name: grant.client.name,
      grantedAt: grant.granted_at,
    })),
  };
}

const revokeInput = z.object({ clientId: z.string().min(1).max(200) });

/** Revogar apaga as sessoes do app e invalida o refresh token. */
export async function revokeConnection(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = revokeInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { error } = await db.auth.oauth.revokeGrant({ clientId: parsed.data.clientId });
  if (error) {
    console.error("Falha em revogar conexão:", error.code);
    return fail("failed");
  }
  return { ok: true };
}
