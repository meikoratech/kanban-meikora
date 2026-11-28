/** Iniciais para o avatar: "Ana Souza" vira AS; sem nome, usa o e-mail ("ana.souza@x" vira AS). */
export function initials(name: string) {
  const parts = name.trim().split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}
