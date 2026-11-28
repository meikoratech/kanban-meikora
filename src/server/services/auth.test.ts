import { describe, expect, it, vi } from "vitest";
import { acceptInvite, requestPasswordReset, resetPassword, signIn } from "./auth";
import type { Db } from "./db";

function fakeDb(overrides: Record<string, unknown> = {}) {
  const auth = {
    signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
    resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
    verifyOtp: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }),
    updateUser: vi.fn().mockResolvedValue({ error: null }),
    ...overrides,
  };
  const eq = vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn(() => ({ update: vi.fn(() => ({ eq })) }));
  return { db: { auth, from } as unknown as Db, auth, from, eq };
}

const senha = "senha-boa-1234";

describe("signIn", () => {
  it("normaliza o e-mail antes de autenticar", async () => {
    const { db, auth } = fakeDb();
    expect(await signIn(db, { email: " A@B.com ", password: senha })).toEqual({ ok: true });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "a@b.com", password: senha });
  });

  it("nao distingue erro de senha de e-mail inexistente", async () => {
    const { db } = fakeDb({ signInWithPassword: vi.fn().mockResolvedValue({ error: { code: "x" } }) });
    expect(await signIn(db, { email: "a@b.com", password: senha })).toEqual({ ok: false, error: "invalid" });
  });
});

describe("requestPasswordReset", () => {
  it("responde ok mesmo se o Auth falhar, para nao revelar contas", async () => {
    const { db } = fakeDb({ resetPasswordForEmail: vi.fn().mockResolvedValue({ error: { code: "x" } }) });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await requestPasswordReset(db, { email: "a@b.com" })).toEqual({ ok: true });
    spy.mockRestore();
  });

  it("recusa texto que nao e e-mail", async () => {
    const { db, auth } = fakeDb();
    expect(await requestPasswordReset(db, { email: "x" })).toEqual({ ok: false, error: "invalid" });
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });
});

describe("resetPassword", () => {
  it("nao gasta o token com senha fraca ou diferente", async () => {
    const { db, auth } = fakeDb();
    expect(await resetPassword(db, { tokenHash: "t", password: "curta", confirm: "curta" })).toEqual({ ok: false, error: "weak" });
    expect(await resetPassword(db, { tokenHash: "t", password: senha, confirm: "outra-senha-1234" })).toEqual({ ok: false, error: "mismatch" });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("valida o token e troca a senha", async () => {
    const { db, auth } = fakeDb();
    expect(await resetPassword(db, { tokenHash: "t", password: senha, confirm: senha })).toEqual({ ok: true });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: "t" });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: senha });
  });

  it("informa link expirado", async () => {
    const { db, auth } = fakeDb({ verifyOtp: vi.fn().mockResolvedValue({ error: { code: "otp_expired" } }) });
    expect(await resetPassword(db, { tokenHash: "t", password: senha, confirm: senha })).toEqual({ ok: false, error: "expired" });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("sem sessao e sem token, nao troca", async () => {
    const { db } = fakeDb({ updateUser: vi.fn().mockResolvedValue({ error: { code: "session_not_found", status: 401 } }) });
    expect(await resetPassword(db, { password: senha, confirm: senha })).toEqual({ ok: false, error: "expired" });
  });
});

describe("acceptInvite", () => {
  const input = { tokenHash: "t", fullName: " Ana ", password: senha, confirm: senha };

  it("valida antes de gastar o token", async () => {
    const { db, auth } = fakeDb();
    expect(await acceptInvite(db, { ...input, fullName: "  " })).toEqual({ ok: false, error: "name" });
    expect(await acceptInvite(db, { ...input, password: "curta", confirm: "curta" })).toEqual({ ok: false, error: "weak" });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("define a senha e o nome", async () => {
    const { db, auth, from, eq } = fakeDb();
    expect(await acceptInvite(db, input)).toEqual({ ok: true });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: "invite", token_hash: "t" });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: senha, data: { full_name: "Ana" } });
    expect(from).toHaveBeenCalledWith("profiles");
    expect(eq).toHaveBeenCalledWith("id", "u1");
  });

  it("avisa quando o Auth recusa a senha depois de gastar o token", async () => {
    const { db } = fakeDb({ updateUser: vi.fn().mockResolvedValue({ error: { code: "weak_password" } }) });
    expect(await acceptInvite(db, input)).toEqual({ ok: false, error: "rejected" });
  });
});
