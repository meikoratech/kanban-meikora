import { Image } from "@tiptap/extension-image";
import { createClient } from "@/lib/supabase/browser";
import { ATTACHMENT_SCHEME } from "./image-files";

/**
 * Imagem na descricao e nos comentarios. No Markdown fica `![nome](attachment:<caminho>)`,
 * com o caminho do anexo no bucket privado `attachments`. Na tela, o navegador pede
 * uma URL assinada com o token da pessoa: a policy do bucket decide quem ve, igual
 * aos anexos. Imagem de outro endereco (https) continua como estava.
 */

const SIGNED_SECONDS = 60 * 60;

const cache = new Map<string, { url: string; expires: number }>();

export async function signedAttachmentUrl(path: string): Promise<string | null> {
  const hit = cache.get(path);
  if (hit && hit.expires > Date.now()) return hit.url;
  const { data, error } = await createClient().storage.from("attachments").createSignedUrl(path, SIGNED_SECONDS);
  if (error || !data) return null;
  cache.set(path, { url: data.signedUrl, expires: Date.now() + (SIGNED_SECONDS - 120) * 1000 });
  return data.signedUrl;
}

export const AttachmentImage = Image.extend({
  addNodeView() {
    return ({ node, editor }) => {
      const dom = document.createElement("img");
      dom.className = "rich-image";
      dom.draggable = true;
      let current = "";

      const show = (src: string, alt: string | null) => {
        dom.alt = alt ?? "";
        dom.title = alt ?? "";
        if (src === current) return;
        current = src;
        dom.removeAttribute("data-missing");
        if (!src.startsWith(ATTACHMENT_SCHEME)) {
          dom.src = src;
          return;
        }
        dom.removeAttribute("src");
        dom.setAttribute("data-loading", "true");
        void signedAttachmentUrl(src.slice(ATTACHMENT_SCHEME.length)).then((url) => {
          if (current !== src) return;
          dom.removeAttribute("data-loading");
          if (url) dom.src = url;
          else dom.setAttribute("data-missing", "true");
        });
      };

      // Anexo apagado ou sem acesso: mostra o nome no lugar da imagem quebrada.
      dom.addEventListener("error", () => dom.setAttribute("data-missing", "true"));
      // Fora da edicao, clicar abre a imagem inteira em outra aba.
      dom.addEventListener("click", () => {
        if (editor.isEditable || !dom.src) return;
        window.open(dom.src, "_blank", "noopener");
      });

      show(String(node.attrs.src ?? ""), node.attrs.alt as string | null);
      return {
        dom,
        update(updated) {
          if (updated.type.name !== node.type.name) return false;
          show(String(updated.attrs.src ?? ""), updated.attrs.alt as string | null);
          return true;
        },
      };
    };
  },
});
