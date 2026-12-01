/** Repositorio oficial. Quem roda uma versao modificada aponta NEXT_PUBLIC_SOURCE_CODE_URL para o proprio fork. O link "Feito pela Meikora" sempre aponta para ca. */
export const UPSTREAM_SOURCE_CODE_URL = "https://github.com/meikoratech/kanban-meikora";

/** Endereco do codigo-fonte mostrado no app. Valor vazio ou fora de http(s) cai no repositorio oficial. */
export function sourceCodeUrl(configured: string | undefined = process.env.NEXT_PUBLIC_SOURCE_CODE_URL): string {
  const value = configured?.trim();
  if (!value) return UPSTREAM_SOURCE_CODE_URL;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : UPSTREAM_SOURCE_CODE_URL;
  } catch {
    return UPSTREAM_SOURCE_CODE_URL;
  }
}
