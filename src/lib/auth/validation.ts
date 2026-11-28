import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

/** O Auth usa bcrypt, que so aceita ate 72 bytes. */
export const passwordSchema = z
  .string()
  .min(10)
  .refine((value) => new TextEncoder().encode(value).length <= 72);

/** So aceita caminho interno, para o login nao virar um redirecionamento aberto. */
export function safeNext(value: unknown): string {
  if (typeof value !== "string") return "/";
  // Navegadores tratam "\" como "/", entao "/\site.com" tambem sairia do app.
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  // O navegador descarta tab e quebra de linha da URL: "/\t/site.com" viraria "//site.com".
  if (/[\u0000-\u001f\u007f]/.test(value)) return "/";
  // Ultima barreira: o caminho resolvido precisa continuar na mesma origem.
  try {
    if (new URL(value, "http://x").origin !== "http://x") return "/";
  } catch {
    return "/";
  }
  return value;
}
