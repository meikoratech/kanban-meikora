/**
 * Pecas leves das imagens em descricao e comentarios, sem o Tiptap: o campo de
 * comentario usa daqui e o board nao baixa o editor por causa disso.
 */

export const ATTACHMENT_SCHEME = "attachment:";
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
/** O mesmo limite dos anexos (bucket da migration 0007). */
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

/** Imagens de um colar, soltar ou escolher arquivo. Outros arquivos ficam de fora. */
export function imageFiles(list: FileList | null | undefined): File[] {
  return Array.from(list ?? []).filter((file) => IMAGE_TYPES.includes(file.type));
}

export function attachmentMarkdown(path: string, name: string) {
  // Colchetes no nome quebrariam o Markdown da imagem.
  const alt = name.replace(/[[\]]/g, "").trim() || "imagem";
  return `![${alt}](${ATTACHMENT_SCHEME}${path})`;
}
