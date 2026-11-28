"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/auth/validation";
import { acceptInvite, requestPasswordReset, resetPassword, signIn } from "@/server/services/auth";
import { needsSecondFactor, sessionAal, verifyLoginCode } from "@/server/services/mfa";
import { allowRequest, clientIp } from "@/server/rate-limit";
import { createClient } from "@/server/supabase/server";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** 10 envios por minuto por IP nos formularios sem login. O Supabase so ve o IP do Worker. */
async function rateLimited(form: string): Promise<boolean> {
  return !(await allowRequest("AUTH_RATE_LIMIT", `${form}:${clientIp(await headers())}`));
}

export async function loginAction(formData: FormData) {
  const next = safeNext(formData.get("next"));
  if (await rateLimited("login")) redirect(`/login?error=rate_limited&next=${encodeURIComponent(next)}`);
  const db = await createClient();
  const result = await signIn(db, {
    email: text(formData, "email"),
    password: text(formData, "password"),
  });
  if (!result.ok) redirect(`/login?error=${result.error}&next=${encodeURIComponent(next)}`);
  // Quem ligou a verificacao em duas etapas ainda precisa do codigo.
  const { data } = await db.auth.getUser();
  if (data.user && needsSecondFactor(data.user, await sessionAal(db))) {
    redirect(`/login/mfa?next=${encodeURIComponent(next)}`);
  }
  redirect(next);
}

export async function loginMfaAction(formData: FormData) {
  const next = safeNext(formData.get("next"));
  if (await rateLimited("mfa")) redirect(`/login/mfa?error=rate_limited&next=${encodeURIComponent(next)}`);
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user) redirect("/login");
  const result = await verifyLoginCode(db, data.user, { code: text(formData, "code") });
  if (!result.ok) redirect(`/login/mfa?error=${result.error}&next=${encodeURIComponent(next)}`);
  redirect(next);
}

export async function forgotPasswordAction(formData: FormData) {
  if (await rateLimited("forgot")) redirect("/forgot-password?error=rate_limited");
  const result = await requestPasswordReset(await createClient(), { email: text(formData, "email") });
  redirect(result.ok ? "/forgot-password?sent=1" : `/forgot-password?error=${result.error}`);
}

export async function resetPasswordAction(formData: FormData) {
  const tokenHash = text(formData, "tokenHash");
  if (await rateLimited("reset")) {
    redirect(`/reset-password?error=rate_limited${tokenHash ? `&token_hash=${encodeURIComponent(tokenHash)}` : ""}`);
  }
  const result = await resetPassword(await createClient(), {
    tokenHash: tokenHash || undefined,
    password: text(formData, "password"),
    confirm: text(formData, "confirm"),
  });
  if (result.ok) redirect("/");
  // Se o token ainda vale, ele continua na URL. Depois de usado, a sessao basta.
  const keepToken = tokenHash && (result.error === "weak" || result.error === "mismatch");
  redirect(`/reset-password?error=${result.error}${keepToken ? `&token_hash=${encodeURIComponent(tokenHash)}` : ""}`);
}

export async function acceptInviteAction(formData: FormData) {
  const tokenHash = text(formData, "tokenHash");
  if (await rateLimited("invite")) redirect(`/accept-invite?error=rate_limited&token_hash=${encodeURIComponent(tokenHash)}`);
  const result = await acceptInvite(await createClient(), {
    tokenHash,
    fullName: text(formData, "fullName"),
    password: text(formData, "password"),
    confirm: text(formData, "confirm"),
  });
  if (result.ok) redirect("/");
  // O token foi usado e a sessao existe: falta so uma senha que o Auth aceite.
  if (result.error === "rejected") redirect("/reset-password?error=rejected");
  redirect(`/accept-invite?error=${result.error}&token_hash=${encodeURIComponent(tokenHash)}`);
}
