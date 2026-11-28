import { describe, expect, it, vi } from "vitest";
import type { Db } from "./db";
import { confirmTotp, needsSecondFactor, sessionAal, verifyLoginCode } from "./mfa";

const verified = { id: "f1", factor_type: "totp", status: "verified" };
const user = (factors: object[]) => ({ factors }) as never;

function token(claims: object) {
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `x.${body}.y`;
}

describe("needsSecondFactor", () => {
  it("so pede o codigo para quem tem fator verificado e esta em aal1", () => {
    expect(needsSecondFactor(user([verified]), "aal1")).toBe(true);
    expect(needsSecondFactor(user([verified]), "aal2")).toBe(false);
    expect(needsSecondFactor(user([{ ...verified, status: "unverified" }]), "aal1")).toBe(false);
    expect(needsSecondFactor(user([]), "aal1")).toBe(false);
  });
});

describe("sessionAal", () => {
  it("le o aal do token da sessao", async () => {
    const db = { auth: { getSession: async () => ({ data: { session: { access_token: token({ aal: "aal2" }) } } }) } } as unknown as Db;
    expect(await sessionAal(db)).toBe("aal2");
  });
  it("sem sessao, null", async () => {
    const db = { auth: { getSession: async () => ({ data: { session: null } }) } } as unknown as Db;
    expect(await sessionAal(db)).toBeNull();
  });
});

describe("codigos", () => {
  it("recusa codigo fora do formato sem chamar o Auth", async () => {
    const challengeAndVerify = vi.fn();
    const db = { auth: { mfa: { challengeAndVerify } } } as unknown as Db;
    expect(await confirmTotp(db, { factorId: "00000000-0000-4000-a000-000000000001", code: "12a456" })).toEqual({ ok: false, error: "invalid" });
    expect(await verifyLoginCode(db, user([verified]), { code: "123" })).toEqual({ ok: false, error: "invalid" });
    expect(challengeAndVerify).not.toHaveBeenCalled();
  });
  it("login usa o fator verificado", async () => {
    const challengeAndVerify = vi.fn().mockResolvedValue({ error: null });
    const db = { auth: { mfa: { challengeAndVerify } } } as unknown as Db;
    expect(await verifyLoginCode(db, user([verified]), { code: " 123456 " })).toEqual({ ok: true });
    expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: "f1", code: "123456" });
  });
});
