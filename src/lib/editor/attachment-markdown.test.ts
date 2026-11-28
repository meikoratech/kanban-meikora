// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { editorExtensions } from "./extensions";

describe("imagem de anexo no Markdown", () => {
  it("volta igual depois de abrir e salvar a descricao", () => {
    const md = "Passos para reproduzir:\n\n![print do bug.png](attachment:5b1c0f3e-0000-4000-a000-000000000001/9d2e7c55-0000-4000-a000-000000000002)\n\nDepois o erro aparece.";
    const editor = new Editor({ extensions: editorExtensions, content: md, contentType: "markdown" });
    expect(editor.getMarkdown().trim()).toBe(md);
    editor.destroy();
  });
});
