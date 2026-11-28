import type { User } from "@supabase/supabase-js";
import { z } from "zod";
import type { Db } from "./db";
import { fail, type ServiceResult } from "./result";

const code = z.string().trim().regex(/^\d{6}$/);
const factorId = z.string().uuid();

/** `aal` do token da sessao atual. O getUser da requisicao ja validou esse token. */
export async function sessionAal(db: Db): Promise<string | null> {
  const { data } = await db.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(payload.padEnd(payload.length + ((4 - (payload.length % 4)) % 4), "=")));
    return typeof claims.aal === "string" ? claims.aal : null;
  } catch {
    return null;
  }
}

export function verifiedTotp(user: Pick<User, "factors">) {
  return (user.factors ?? []).filter((factor) => factor.factor_type === "totp" && factor.status === "verified");
}

/** Quem ligou o TOTP precisa do codigo antes de ver qualquer dado (a RLS tambem exige). */
export function needsSecondFactor(user: Pick<User, "factors">, aal: string | null): boolean {
  return verifiedTotp(user).length > 0 && aal !== "aal2";
}

export type TotpEnrollment = { factorId: string; qrCode: string; secret: string };

/** Comeca o cadastro: apaga tentativas antigas nao confirmadas e devolve o QR code. */
export async function enrollTotp(db: Db): Promise<ServiceResult<TotpEnrollment>> {
  const { data: factors, error: listError } = await db.auth.mfa.listFactors();
  if (listError) return fail("failed");
  if (factors.totp.some((factor) => factor.status === "verified")) return fail("conflict");
  for (const factor of factors.all.filter((item) => item.factor_type === "totp" && item.status !== "verified")) {
    await db.auth.mfa.unenroll({ factorId: factor.id });
  }

  const { data, error } = await db.auth.mfa.enroll({ factorType: "totp", friendlyName: "Autenticador", issuer: "Kanban Meikora" });
  if (error || !data) return fail("failed");
  return { ok: true, data: { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret } };
}

/** Confirma o cadastro com o primeiro codigo. A sessao passa a ser aal2. */
export async function confirmTotp(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = z.object({ factorId, code }).safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { error } = await db.auth.mfa.challengeAndVerify(parsed.data);
  return error ? fail("invalid") : { ok: true };
}

/** Codigo do login: usa o fator verificado da pessoa. */
export async function verifyLoginCode(db: Db, user: Pick<User, "factors">, input: unknown): Promise<ServiceResult> {
  const parsed = z.object({ code }).safeParse(input);
  if (!parsed.success) return fail("invalid");
  const factor = verifiedTotp(user)[0];
  if (!factor) return fail("not_found");
  const { error } = await db.auth.mfa.challengeAndVerify({ factorId: factor.id, code: parsed.data.code });
  return error ? fail("invalid") : { ok: true };
}

/** Desligar exige a sessao aal2 (o Auth recusa com aal1). */
export async function removeTotp(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = z.object({ factorId }).safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { error } = await db.auth.mfa.unenroll(parsed.data);
  return error ? fail("forbidden") : { ok: true };
}

/**
 * Libera o token do OAuth (MCP) deste cliente para quem tem o segundo fator: o Auth
 * aprova autorizacoes mesmo com sessao aal1, entao a RLS so aceita o `client_id`
 * aprovado aqui, pela tela de consentimento, com sessao aal2.
 */
export async function trustOAuthClient(db: Db, input: unknown): Promise<ServiceResult> {
  const parsed = z.object({ clientId: z.string().min(1).max(200) }).safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { error } = await db
    .from("oauth_mfa_clients")
    .upsert({ client_id: parsed.data.clientId }, { onConflict: "user_id,client_id", ignoreDuplicates: true });
  return error ? fail("forbidden") : { ok: true };
}
