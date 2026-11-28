import { describe, expect, it } from "vitest";
import { escapeLike, matchTitle, normalizeText, parseTaskRef } from "./search";

describe("matchTitle", () => {
  it("ignora acento e caixa", () => {
    expect(normalizeText("Relatório FINAL")).toBe("relatorio final");
    expect(matchTitle("RELATORIO", "Revisar relatório")).toBe(2);
  });
  it("tolera erro de digitacao em palavra longa", () => {
    expect(matchTitle("relatoro", "Revisar relatório")).toBe(1);
    expect(matchTitle("revizar", "Revisar relatório")).toBe(1);
  });
  it("palavra curta precisa bater", () => {
    expect(matchTitle("ab", "Revisar relatório")).toBe(0);
  });
  it("toda palavra buscada precisa aparecer", () => {
    expect(matchTitle("relatorio revisar", "Revisar relatório")).toBe(2);
    expect(matchTitle("relatorio orcamento", "Revisar relatório")).toBe(0);
  });
  it("sem texto, sem resultado", () => {
    expect(matchTitle("  ", "x")).toBe(0);
    expect(matchTitle("!!!", "x")).toBe(0);
  });
});

describe("parseTaskRef", () => {
  it("le o numero", () => {
    expect(parseTaskRef(" web-12 ")).toEqual({ identifier: "WEB", sequence: 12 });
    expect(parseTaskRef("relatorio")).toBeNull();
    expect(parseTaskRef("web-0")).toBeNull();
  });
});

describe("escapeLike", () => {
  it("curinga digitado vale como texto", () => {
    expect(escapeLike("50%_a\\")).toBe("50\\%\\_a\\\\");
  });
});
