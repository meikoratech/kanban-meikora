/** Logo do projeto no bucket publico `project-logos`, em <project_id>/<nome>. */

export const LOGO_BUCKET = "project-logos";
export const LOGO_MAX_BYTES = 512 * 1024;
export const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export function projectLogoUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  return `${base}/storage/v1/object/public/${LOGO_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** Caminho novo, com nome aleatorio: a URL muda a cada troca e o cache nao mostra a antiga. */
export function newLogoPath(projectId: string, mimeType: string, id: string = crypto.randomUUID()): string | null {
  const ext = LOGO_TYPES[mimeType];
  return ext ? `${projectId}/${id}.${ext}` : null;
}
