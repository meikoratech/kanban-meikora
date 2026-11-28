import { z } from "zod";
import { emailSchema, passwordSchema } from "@/lib/auth/validation";
import type { Db } from "./db";

const passwordPair = z
  .object({ password: z.string(), confirm: z.string() })
  .superRefine(({ password, confirm }, ctx) => {
    if (!passwordSchema.safeParse(password).success) {
      ctx.addIssue({ code: "custom", message: "weak", path: ["password"] });
    } else if (password !== confirm) {
      ctx.addIssue({ code: "custom", message: "mismatch", path: ["confirm"] });
    }
  });

function pairError(error: z.ZodError): "weak" | "mismatch" {
  return error.issues.some((issue) => issue.message === "mismatch") ? "mismatch" : "weak";
}

const signInInput = z.object({ email: emailSchema, password: z.string().min(1) });

export async function signIn(db: Db, input: unknown): Promise<{ ok: true } | { ok: false; error: "invalid" }> {
  const parsed = signInInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { error } = await db.auth.signInWithPassword(parsed.data);
  return error ? { ok: false, error: "invalid" } : { ok: true };
}

/** Responde igual para e-mail conhecido ou nao, para nao revelar quem tem conta. */
export async function requestPasswordReset(db: Db, input: unknown): Promise<{ ok: true } | { ok: false; error: "invalid" }> {
  const parsed = z.object({ email: emailSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { error } = await db.auth.resetPasswordForEmail(parsed.data.email);
  if (error) console.error("Falha ao pedir redefinição de senha:", error.code ?? error.status);
  return { ok: true };
}

const tokenHash = z.string().min(1).max(200);

export type ResetPasswordResult =
  | { ok: true }
  | { ok: false; error: "weak" | "mismatch" | "expired" | "rejected" };

/** Com link do e-mail, valida o token primeiro. Sem link, vale a sessao da pessoa. */
export async function resetPassword(db: Db, input: unknown): Promise<ResetPasswordResult> {
  const parsed = passwordPair.safeParse(input);
  if (!parsed.success) return { ok: false, error: pairError(parsed.error) };

  const token = z.object({ tokenHash: tokenHash.optional() }).safeParse(input);
  if (!token.success) return { ok: false, error: "expired" };

  if (token.data.tokenHash) {
    const { error } = await db.auth.verifyOtp({ type: "recovery", token_hash: token.data.tokenHash });
    if (error) return { ok: false, error: "expired" };
  }

  const { error } = await db.auth.updateUser({ password: parsed.data.password });
  if (!error) return { ok: true };
  return { ok: false, error: error.code === "session_not_found" || error.status === 401 ? "expired" : "rejected" };
}

export type AcceptInviteResult =
  | { ok: true }
  | { ok: false; error: "weak" | "mismatch" | "name" | "expired" | "rejected" };

export async function acceptInvite(db: Db, input: unknown): Promise<AcceptInviteResult> {
  const parsed = passwordPair.safeParse(input);
  if (!parsed.success) return { ok: false, error: pairError(parsed.error) };

  const rest = z
    .object({ tokenHash, fullName: z.string().trim().min(1).max(120) })
    .safeParse(input);
  if (!rest.success) {
    const nameIssue = rest.error.issues.some((issue) => issue.path[0] === "fullName");
    return { ok: false, error: nameIssue ? "name" : "expired" };
  }

  const { data, error } = await db.auth.verifyOtp({ type: "invite", token_hash: rest.data.tokenHash });
  if (error || !data.user) return { ok: false, error: "expired" };

  const update = await db.auth.updateUser({
    password: parsed.data.password,
    data: { full_name: rest.data.fullName },
  });
  // O token ja foi usado: quem chamou manda a pessoa, ja com sessao, escolher outra senha.
  if (update.error) return { ok: false, error: "rejected" };

  const profile = await db.from("profiles").update({ full_name: rest.data.fullName }).eq("id", data.user.id);
  if (profile.error) console.error("Falha ao salvar o nome no perfil:", profile.error.code);
  return { ok: true };
}
