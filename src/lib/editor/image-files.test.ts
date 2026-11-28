import { describe, expect, it } from "vitest";
import { attachmentMarkdown, imageFiles } from "./image-files";

describe("imagens na descricao", () => {
  it("monta o Markdown com o caminho do anexo", () => {
    expect(attachmentMarkdown("t1/abc", "print do bug.png")).toBe("![print do bug.png](attachment:t1/abc)");
  });
  it("tira colchetes do nome e usa 'imagem' quando sobra nada", () => {
    expect(attachmentMarkdown("t1/abc", "[tela].png")).toBe("![tela.png](attachment:t1/abc)");
    expect(attachmentMarkdown("t1/abc", "[]")).toBe("![imagem](attachment:t1/abc)");
  });
  it("so deixa passar imagens raster", () => {
    const files = [
      new File(["x"], "a.png", { type: "image/png" }),
      new File(["x"], "b.svg", { type: "image/svg+xml" }),
      new File(["x"], "c.pdf", { type: "application/pdf" }),
      new File(["x"], "d.webp", { type: "image/webp" }),
    ];
    const list = { length: files.length, item: (i: number) => files[i], [Symbol.iterator]: () => files[Symbol.iterator]() };
    expect(imageFiles(list as unknown as FileList).map((file) => file.name)).toEqual(["a.png", "d.webp"]);
  });
});
