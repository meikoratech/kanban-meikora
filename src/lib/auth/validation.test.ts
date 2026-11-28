import { describe, expect, it } from "vitest";
import { emailSchema, passwordSchema, safeNext } from "./validation";

describe("safeNext", () => {
  it("mantem caminhos internos", () => {
    expect(safeNext("/settings/members?x=1")).toBe("/settings/members?x=1");
  });

  it.each([
    "https://site.com",
    "//site.com",
    "/\\site.com",
    "/\t/site.com",
    "/\n/site.com",
    "/\r/site.com",
    "/\u0000/site.com",
    "/\u007f/site.com",
    "site.com",
    "",
    null,
    undefined,
    1,
  ])(
    "recusa %s",
    (value) => {
      expect(safeNext(value)).toBe("/");
    },
  );
});

describe("passwordSchema", () => {
  it("exige 10 caracteres", () => {
    expect(passwordSchema.safeParse("123456789").success).toBe(false);
    expect(passwordSchema.safeParse("1234567890").success).toBe(true);
  });

  it("recusa mais de 72 bytes", () => {
    expect(passwordSchema.safeParse("a".repeat(73)).success).toBe(false);
    expect(passwordSchema.safeParse("ç".repeat(37)).success).toBe(false);
  });
});

describe("emailSchema", () => {
  it("normaliza para minusculas, como o Auth", () => {
    expect(emailSchema.parse("  Pessoa@Exemplo.COM ")).toBe("pessoa@exemplo.com");
  });

  it("recusa texto que nao e e-mail", () => {
    expect(emailSchema.safeParse("pessoa").success).toBe(false);
  });
});
