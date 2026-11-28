import { describe, expect, it } from "vitest";
import { sourceCodeUrl, UPSTREAM_SOURCE_CODE_URL } from "./source-code";

describe("link do codigo-fonte", () => {
  it("usa o repositorio oficial sem configuracao", () => {
    expect(sourceCodeUrl(undefined)).toBe(UPSTREAM_SOURCE_CODE_URL);
    expect(sourceCodeUrl("")).toBe(UPSTREAM_SOURCE_CODE_URL);
    expect(sourceCodeUrl("   ")).toBe(UPSTREAM_SOURCE_CODE_URL);
  });
  it("usa o fork configurado", () => {
    expect(sourceCodeUrl(" https://git.exemplo.com/time/kanban ")).toBe("https://git.exemplo.com/time/kanban");
  });
  it("recusa endereco que nao e http(s)", () => {
    expect(sourceCodeUrl("javascript:alert(1)")).toBe(UPSTREAM_SOURCE_CODE_URL);
    expect(sourceCodeUrl("github.com/fork")).toBe(UPSTREAM_SOURCE_CODE_URL);
  });
});
