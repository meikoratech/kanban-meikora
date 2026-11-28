import type { AnyExtension } from "@tiptap/core";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Image } from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";

/**
 * Blocos suportados pelo editor (plano, secao 12): titulos, listas, checklists,
 * codigo, tabelas, links e imagens. Markdown e o formato canonico.
 *
 * O link aceita `mention:`, o formato da mencao em comentarios (`src/lib/comments/mentions.ts`).
 * No editor, clicar no link posiciona o cursor; fora dele, o link abre em outra aba.
 */
export const editorExtensions: AnyExtension[] = [
  StarterKit.configure({
    link: { openOnClick: false, protocols: ["mention"] },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit,
  Image,
  Markdown,
];
