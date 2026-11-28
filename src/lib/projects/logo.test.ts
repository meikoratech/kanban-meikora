import { describe, expect, it } from "vitest";
import { newLogoPath, projectLogoUrl } from "./logo";

describe("logo do projeto", () => {
  it("monta o caminho na pasta do projeto, pela extensao do tipo", () => {
    expect(newLogoPath("p1", "image/png", "abc")).toBe("p1/abc.png");
    expect(newLogoPath("p1", "image/jpeg", "abc")).toBe("p1/abc.jpg");
  });
  it("recusa tipo fora da lista, como SVG", () => {
    expect(newLogoPath("p1", "image/svg+xml", "abc")).toBeNull();
  });
  it("URL publica do bucket", () => {
    expect(projectLogoUrl("p1/abc.png")).toMatch(/\/storage\/v1\/object\/public\/project-logos\/p1\/abc\.png$/);
  });
});
