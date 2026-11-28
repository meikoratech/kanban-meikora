/** Passo entre cards. A renumeracao fina fica no trigger rebalance_column. */
export const SORT_STEP = 65535;

/** Posicao entre dois vizinhos. Sem vizinho de um lado, anda um passo. */
export function sortBetween(prev: number | null, next: number | null): number {
  if (prev !== null && next !== null) return (prev + next) / 2;
  if (prev !== null) return prev + SORT_STEP;
  if (next !== null) return next - SORT_STEP;
  return SORT_STEP;
}

/** Empate na ordem decide pelo numero, igual ao rebalance_column. */
export function compareTasks(
  a: { sort_order: number; sequence_id: number },
  b: { sort_order: number; sequence_id: number },
): number {
  return a.sort_order - b.sort_order || a.sequence_id - b.sequence_id;
}
