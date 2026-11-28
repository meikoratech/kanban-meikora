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
  return value;
}
