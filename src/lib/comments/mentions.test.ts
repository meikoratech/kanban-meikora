// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { editorExtensions } from "@/lib/editor/extensions";
import { mentionedIds, mentionLink, mentionQuery, mentionsToPlain, plainToMentions } from "./mentions";

const ana = { userId: "a0000000-0000-4000-a000-000000000001", name: "Ana" };
const anaPaula = { userId: "a0000000-0000-4000-a000-000000000002", name: "Ana Paula" };
const pedro = { userId: "a0000000-0000-4000-a000-000000000003", name: "Pedro [PM]" };

describe("mencoes", () => {
  it("monta o link que o trigger le, sem colchetes no nome", () => {
    expect(mentionLink(ana)).toBe(`[@Ana](mention:${ana.userId})`);
    expect(mentionLink(pedro)).toBe(`[@Pedro PM](mention:${pedro.userId})`);
  });

  it("converte @Nome em link, preferindo o nome mais longo", () => {
    const out = plainToMentions("Oi @Ana Paula e @ana, veja", [ana, anaPaula]);
    expect(out).toBe(`Oi ${mentionLink(anaPaula)} e ${mentionLink(ana)}, veja`);
    expect(mentionedIds(out)).toEqual([anaPaula.userId, ana.userId]);
  });

  it("nao converte e-mail, palavra colada nem nome desconhecido", () => {
    expect(plainToMentions("ana@empresa.com", [ana])).toBe("ana@empresa.com");
    expect(plainToMentions("@Anabela chegou", [ana])).toBe("@Anabela chegou");
    expect(plainToMentions("@Joao", [ana])).toBe("@Joao");
  });

  it("mantem links que ja existem e volta para texto ao editar", () => {
    const body = `${mentionLink(ana)} e @Ana Paula`;
    const out = plainToMentions(body, [ana, anaPaula]);
    expect(out).toBe(`${mentionLink(ana)} e ${mentionLink(anaPaula)}`);
    expect(mentionsToPlain(out)).toBe("@Ana e @Ana Paula");
    expect(plainToMentions(mentionsToPlain(out), [ana, anaPaula])).toBe(out);
  });

  it("acha o termo que esta sendo digitado depois do @", () => {
    expect(mentionQuery("Oi @an", 6)).toEqual({ start: 3, query: "an" });
    expect(mentionQuery("Oi @Ana Pa", 10)).toEqual({ start: 3, query: "Ana Pa" });
    expect(mentionQuery("ana@emp", 7)).toBeNull();
    expect(mentionQuery("sem nada", 8)).toBeNull();
  });

  it("o link sobrevive a ida e volta no editor", () => {
    const md = `Oi ${mentionLink(ana)}, veja o **PR**.`;
    const editor = new Editor({ extensions: editorExtensions, content: md, contentType: "markdown" });
    const out = editor.getMarkdown();
    const html = editor.getHTML();
    editor.destroy();
    expect(out).toBe(md);
    expect(html).toContain(`href="mention:${ana.userId}"`);
  });

  it("o editor descarta link javascript:", () => {
    const editor = new Editor({ extensions: editorExtensions, content: "[x](javascript:alert(1))", contentType: "markdown" });
    const html = editor.getHTML();
    editor.destroy();
    expect(html).not.toContain("javascript:");
  });
});
