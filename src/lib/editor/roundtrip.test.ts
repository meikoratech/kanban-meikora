// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { editorExtensions } from "@/lib/editor/extensions";

const dir = join(__dirname, "roundtrip-fixtures");
const fixtures = readdirSync(dir).filter((f) => f.endsWith(".md")).sort();

function roundTrip(md: string): string {
  const editor = new Editor({
    extensions: editorExtensions,
    content: md,
    contentType: "markdown",
  });
  const out = editor.getMarkdown();
  editor.destroy();
  return out;
}

/**
 * Diferencas aceitas (cosmeticas), achadas no spike:
 * - o serializador alinha as colunas das tabelas e poe uma linha em branco a mais antes delas;
 * - e-mail solto vira link mailto.
 * Qualquer outra diferenca faz o teste falhar.
 */
function normalize(md: string): string {
  return md
    .trim()
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\[([^\]]+)\]\(mailto:\1\)/g, "$1")
    .split("\n")
    .map((line) =>
      line.startsWith("|")
        ? line.replace(/-{3,}/g, "---").replace(/ {2,}/g, " ")
        : line,
    )
    .join("\n");
}

describe("round-trip Markdown no Tiptap", () => {
  it("tem 10 textos", () => expect(fixtures).toHaveLength(10));

  it.each(fixtures)("%s preserva o conteudo", (file) => {
    const md = readFileSync(join(dir, file), "utf8").trim();
    expect(normalize(roundTrip(md))).toBe(normalize(md));
  });

  it.each(fixtures)("%s estabiliza depois da primeira gravacao", (file) => {
    const md = readFileSync(join(dir, file), "utf8");
    const once = roundTrip(md);
    expect(roundTrip(once)).toBe(once);
  });
});
