import { arrayMove } from "@dnd-kit/sortable";

export const COLUMN_PREFIX = "column:";
export const ALL_LANE = "all";
export const ANY_COLUMN = "any";

/**
 * Ids dos cards por celula, na ordem da tela. A celula e `raia:coluna`, e o card e
 * `raia:task`: com varios responsaveis, a mesma task aparece em mais de uma raia, e
 * o dnd-kit exige id unico.
 */
export type Columns = Record<string, string[]>;

export const cellKey = (lane: string, column: string) => `${lane}:${column}`;
export const cardKey = (lane: string, taskId: string) => `${lane}:${taskId}`;
export const laneOfKey = (key: string) => key.slice(0, key.indexOf(":"));
export const restOfKey = (key: string) => key.slice(key.indexOf(":") + 1);

export const isTempId = (id: string) => id.startsWith("temp-");

/** Celula de um card, ou a da propria coluna quando o alvo e a area vazia dela. */
export function containerOf(id: string, columns: Columns): string | undefined {
  return id.startsWith(COLUMN_PREFIX)
    ? id.slice(COLUMN_PREFIX.length)
    : Object.keys(columns).find((key) => columns[key].includes(id));
}

/**
 * Leva o card para a celula do alvo, na posicao do alvo. Sobre a area vazia, entra
 * no fim do que esta visivel. Dentro da mesma celula nao muda nada. Com `lockLane`
 * (raias de prazo, que nao sao um valor da task), so a coluna pode mudar.
 */
export function moveAcross(
  columns: Columns,
  activeId: string,
  overId: string,
  visibleLimit: number,
  lockLane = false,
): Columns {
  const from = containerOf(activeId, columns);
  let to = containerOf(overId, columns);
  if (!from || !to) return columns;

  let over = overId;
  if (lockLane && laneOfKey(to) !== laneOfKey(from)) {
    to = cellKey(laneOfKey(from), restOfKey(to));
    over = `${COLUMN_PREFIX}${to}`;
  }
  if (from === to || !columns[to]) return columns;

  const target = columns[to];
  const overIndex = target.indexOf(over);
  const index = overIndex >= 0 ? overIndex : Math.min(target.length, visibleLimit);
  return {
    ...columns,
    [from]: columns[from].filter((id) => id !== activeId),
    [to]: [...target.slice(0, index), activeId, ...target.slice(index)],
  };
}

/**
 * Previa do arrasto. Coluna recolhida no board nao mostra cards: o card so entra nela
 * ao soltar (`planDrop`). Abrir a coluna sob o ponteiro mudava a largura do board, o
 * alvo mudava junto e a tela quebrava (KM-7).
 */
export function previewMove(
  columns: Columns,
  activeId: string,
  overId: string,
  visibleLimit: number,
  lockLane: boolean,
  collapsedColumns: ReadonlySet<string>,
): Columns {
  const to = containerOf(overId, columns);
  if (to && collapsedColumns.has(restOfKey(to))) return columns;
  return moveAcross(columns, activeId, overId, visibleLimit, lockLane);
}

/** Vizinhos reais: um card recem-criado ainda nao existe no banco. */
export function realNeighbors(ids: string[], index: number) {
  const prevId = ids.slice(0, index).findLast((id) => !isTempId(id)) ?? null;
  const nextId = ids.slice(index + 1).find((id) => !isTempId(id)) ?? null;
  return { prevId, nextId };
}

export type DropPlan = {
  /** Muda estado e/ou ordem. */
  move: { stateId: string; prevId: string | null; nextId: string | null } | null;
  /** Troca o valor da raia: a pessoa de origem sai e a de destino entra. */
  lane: { from: string; to: string } | null;
};

/**
 * O que soltar um card significa. Recebe as celulas como estao na tela, e aplica o
 * alvo de novo: soltar logo ao entrar na celula chega antes de o rascunho renderizar.
 */
export function planDrop(args: {
  columns: Columns;
  base: Columns;
  cardId: string;
  overId: string;
  taskStateId: string;
  visibleLimit: number;
  lockLane: boolean;
  /** Falso quando a ordem da tela nao e a manual, ou quando as celulas nao sao estados. */
  reorderable: boolean;
}): DropPlan | null {
  const { base, cardId, overId, taskStateId, visibleLimit, lockLane, reorderable } = args;
  const current = moveAcross(args.columns, cardId, overId, visibleLimit, lockLane);
  const origin = containerOf(cardId, base);
  const target = containerOf(cardId, current);
  if (!origin || !target) return null;

  const taskId = restOfKey(cardId);
  const column = restOfKey(target);
  const stateId = column === ANY_COLUMN ? taskStateId : column;
  const fromLane = laneOfKey(origin);
  const toLane = laneOfKey(target);
  const laneChanged = fromLane !== toLane;
  const stateChanged = stateId !== taskStateId;

  // Quem acabou de entrar na celula ja esta na posicao do alvo. Quem ja estava troca de lugar com ele.
  let ids = current[target];
  const overIndex = ids.indexOf(overId);
  const activeIndex = ids.indexOf(cardId);
  const alreadyThere = containerOf(cardId, args.columns) === target;
  if (alreadyThere && overIndex >= 0 && overIndex !== activeIndex) ids = arrayMove(ids, activeIndex, overIndex);
  const index = ids.indexOf(cardId);
  const reordered = reorderable && (laneChanged || base[target]?.[index] !== cardId);

  let move: DropPlan["move"] = null;
  if (stateChanged || reordered) {
    // Ao entrar em raia onde a task ja esta, a outra copia dela nao conta como vizinha.
    const cards = ids.filter((id) => id === cardId || restOfKey(id) !== taskId);
    move = {
      stateId,
      ...(reorderable
        ? realNeighbors(cards.map(restOfKey), cards.indexOf(cardId))
        : { prevId: null, nextId: null }),
    };
  }
  const lane = laneChanged ? { from: fromLane, to: toLane } : null;
  return move || lane ? { move, lane } : null;
}

/**
 * Coluna que nasce recolhida no board: so as de estado fechado (completed e
 * cancelled). Estados started, como Em revisao e Completo, ficam abertos.
 */
export function closedByDefault(column: { stateId?: string | null }, states: { id: string; group: string }[]) {
  const group = column.stateId ? states.find((state) => state.id === column.stateId)?.group : undefined;
  return group === "completed" || group === "cancelled";
}
