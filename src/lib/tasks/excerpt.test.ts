import { describe, expect, it } from "vitest";
import { plainExcerpt } from "./excerpt";

describe("plainExcerpt", () => {
  it("tira a marcacao e mantem o texto", () => {
    expect(plainExcerpt("# Passos\n\n- abrir **o site**\n- clicar em [Salvar](https://x.com)")).toBe(
      "Passos abrir o site clicar em Salvar",
    );
  });
  it("imagem some e mencao vira @Nome", () => {
    expect(plainExcerpt("Veja ![tela](attachment:a/b.png) [@Ana](mention:123)")).toBe("Veja @Ana");
  });
  it("corta no limite", () => {
    expect(plainExcerpt("a".repeat(50), 10)).toBe(`${"a".repeat(9)}…`);
  });
  it("vazio continua vazio", () => {
    expect(plainExcerpt(null)).toBe("");
  });
});
