import { describe, expect, it } from "vitest";
import { mentionLink } from "@/lib/comments/mentions";
import { withMentions } from "./write";

const ana = { userId: "a0000000-0000-4000-a000-000000000001", name: "Ana Souza", email: "ana@empresa.com", hasAccess: true };
const pedro = { userId: "a0000000-0000-4000-a000-000000000002", name: "Pedro", email: "pedro@empresa.com", hasAccess: true };

describe("withMentions (add_comment)", () => {
  it("troca @e-mail e @Nome pelo link", () => {
    const out = withMentions("@ana@empresa.com e @Pedro, vejam.", [
      { who: "ana@empresa.com", person: ana },
      { who: "pedro", person: pedro },
    ]);
    expect(out).toBe(`${mentionLink(ana)} e ${mentionLink(pedro)}, vejam.`);
  });

  it("quem nao aparece no texto entra no comeco", () => {
    expect(withMentions("O PR está aberto.", [{ who: "Ana", person: ana }])).toBe(`${mentionLink(ana)} O PR está aberto.`);
  });

  it("nao cita duas vezes a mesma pessoa", () => {
    const out = withMentions("Oi", [
      { who: "Ana", person: ana },
      { who: "ana@empresa.com", person: ana },
    ]);
    expect(out).toBe(`${mentionLink(ana)} Oi`);
  });
});
