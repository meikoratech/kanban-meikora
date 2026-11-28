import { describe, expect, it } from "vitest";
import { COLUMN_PREFIX, closedByDefault, containerOf, moveAcross, planDrop, previewMove, realNeighbors } from "./columns";

const columns = { a: ["1", "2"], b: ["3"], c: [] as string[] };

describe("containerOf", () => {
  it("acha a coluna do card e reconhece o id da coluna", () => {
    expect(containerOf("3", columns)).toBe("b");
    expect(containerOf(`${COLUMN_PREFIX}c`, columns)).toBe("c");
    expect(containerOf("9", columns)).toBeUndefined();
  });
});

describe("moveAcross", () => {
  it("entra na posicao do card alvo", () => {
    expect(moveAcross(columns, "1", "3", 50)).toEqual({ a: ["2"], b: ["1", "3"], c: [] });
  });
  it("sobre a area vazia, vai para o fim", () => {
    expect(moveAcross(columns, "1", `${COLUMN_PREFIX}b`, 50)).toEqual({ a: ["2"], b: ["3", "1"], c: [] });
    expect(moveAcross(columns, "1", `${COLUMN_PREFIX}c`, 50)).toEqual({ a: ["2"], b: ["3"], c: ["1"] });
  });
  it("nao esconde o card depois do limite visivel", () => {
    const moved = moveAcross({ a: ["1"], b: ["2", "3", "4"] }, "1", `${COLUMN_PREFIX}b`, 2);
    expect(moved.b).toEqual(["2", "3", "1", "4"]);
  });
  it("na mesma coluna ou com alvo desconhecido, nao muda nada", () => {
    expect(moveAcross(columns, "1", "2", 50)).toBe(columns);
    expect(moveAcross(columns, "1", "9", 50)).toBe(columns);
    expect(moveAcross(columns, "1", `${COLUMN_PREFIX}x`, 50)).toBe(columns);
  });
});

describe("moveAcross com raia travada", () => {
  it("raia de prazo: so a coluna muda, na mesma raia", () => {
    const cells = { "today:s1": ["today:t1"], "today:s2": [], "later:s1": [], "later:s2": ["later:t2"] };
    const moved = moveAcross(cells, "today:t1", "later:t2", 50, true);
    expect(moved["today:s2"]).toEqual(["today:t1"]);
    expect(moved["later:s2"]).toEqual(["later:t2"]);
  });
});

describe("previewMove (KM-7)", () => {
  const cells = { "all:s1": ["all:t1", "all:t2"], "all:s2": ["all:t3"], "all:done": ["all:t4"] };
  const closed = new Set(["done"]);

  it("sobre coluna recolhida, a previa nao muda: o card so entra ao soltar", () => {
    expect(previewMove(cells, "all:t1", `${COLUMN_PREFIX}all:done`, 50, false, closed)).toBe(cells);
  });
  it("sobre coluna aberta, segue o moveAcross", () => {
    expect(previewMove(cells, "all:t1", "all:t3", 50, false, closed)).toEqual(moveAcross(cells, "all:t1", "all:t3", 50));
  });
  it("soltar na recolhida depois da previa parada leva ao estado dela, no fim do visivel", () => {
    const draft = previewMove(cells, "all:t1", `${COLUMN_PREFIX}all:done`, 50, false, closed);
    const plan = planDrop({
      columns: draft,
      base: cells,
      cardId: "all:t1",
      overId: `${COLUMN_PREFIX}all:done`,
      taskStateId: "s1",
      visibleLimit: 50,
      lockLane: false,
      reorderable: true,
    });
    expect(plan).toEqual({ lane: null, move: { stateId: "done", prevId: "t4", nextId: null } });
  });
  it("com a previa ja em outra coluna aberta, soltar na recolhida ainda vai para ela", () => {
    const draft = previewMove(cells, "all:t1", "all:t3", 50, false, closed);
    const stuck = previewMove(draft, "all:t1", `${COLUMN_PREFIX}all:done`, 50, false, closed);
    const plan = planDrop({
      columns: stuck,
      base: cells,
      cardId: "all:t1",
      overId: `${COLUMN_PREFIX}all:done`,
      taskStateId: "s1",
      visibleLimit: 50,
      lockLane: false,
      reorderable: true,
    });
    expect(plan?.move).toEqual({ stateId: "done", prevId: "t4", nextId: null });
  });
});

describe("realNeighbors", () => {
  it("pega os vizinhos diretos", () => {
    expect(realNeighbors(["a", "b", "c"], 1)).toEqual({ prevId: "a", nextId: "c" });
  });
  it("nas pontas, o lado vazio e null", () => {
    expect(realNeighbors(["a", "b"], 0)).toEqual({ prevId: null, nextId: "b" });
    expect(realNeighbors(["a", "b"], 1)).toEqual({ prevId: "a", nextId: null });
  });
  it("pula card que ainda nao existe no banco", () => {
    expect(realNeighbors(["a", "temp-1", "b", "temp-2", "c"], 2)).toEqual({ prevId: "a", nextId: "c" });
  });
});

describe("planDrop", () => {
  const base = {
    "ana:s1": ["ana:t1", "ana:t2"],
    "ana:s2": [],
    "bia:s1": ["bia:t1", "bia:t3"],
    "bia:s2": [],
    "none:s1": [],
    "none:s2": [],
  };
  const args = { base, columns: base, taskStateId: "s1", visibleLimit: 50, lockLane: false, reorderable: true };

  it("entre raias, no mesmo estado: troca a pessoa", () => {
    const plan = planDrop({ ...args, cardId: "ana:t2", overId: "bia:t3" });
    expect(plan?.lane).toEqual({ from: "ana", to: "bia" });
    expect(plan?.move).toEqual({ stateId: "s1", prevId: "t1", nextId: "t3" });
  });

  it("soltar rapido, antes de o rascunho renderizar, nao perde o movimento", () => {
    const plan = planDrop({ ...args, cardId: "ana:t2", overId: `${COLUMN_PREFIX}none:s2` });
    expect(plan).toEqual({ lane: { from: "ana", to: "none" }, move: { stateId: "s2", prevId: null, nextId: null } });
  });

  it("com o rascunho ja na celula de destino, da o mesmo resultado", () => {
    const columns = { ...base, "ana:s1": ["ana:t1"], "none:s2": ["ana:t2"] };
    const plan = planDrop({ ...args, columns, cardId: "ana:t2", overId: `${COLUMN_PREFIX}none:s2` });
    expect(plan).toEqual({ lane: { from: "ana", to: "none" }, move: { stateId: "s2", prevId: null, nextId: null } });
  });

  it("a copia da mesma task na raia de destino nao vira vizinha", () => {
    const plan = planDrop({ ...args, cardId: "ana:t1", overId: "bia:t3" });
    expect(plan?.lane).toEqual({ from: "ana", to: "bia" });
    expect(plan?.move?.prevId).toBeNull();
    expect(plan?.move?.nextId).toBe("t3");
  });

  it("soltar no mesmo lugar nao faz nada", () => {
    expect(planDrop({ ...args, cardId: "ana:t1", overId: "ana:t1" })).toBeNull();
    expect(planDrop({ ...args, cardId: "ana:t1", overId: `${COLUMN_PREFIX}ana:s1` })).toBeNull();
  });

  it("reordena dentro da celula so na ordem manual", () => {
    expect(planDrop({ ...args, cardId: "ana:t1", overId: "ana:t2" })?.move).toEqual({ stateId: "s1", prevId: "t2", nextId: null });
    expect(planDrop({ ...args, reorderable: false, cardId: "ana:t1", overId: "ana:t2" })).toBeNull();
  });

  it("fora da ordem manual, mudar de coluna vai sem vizinhos", () => {
    const plan = planDrop({ ...args, reorderable: false, cardId: "ana:t1", overId: `${COLUMN_PREFIX}ana:s2` });
    expect(plan).toEqual({ lane: null, move: { stateId: "s2", prevId: null, nextId: null } });
  });

  it("raia sem colunas de estado (lista): so troca a raia", () => {
    const cells = { "ana:any": ["ana:t1"], "bia:any": [] };
    const plan = planDrop({ ...args, base: cells, columns: cells, reorderable: false, cardId: "ana:t1", overId: `${COLUMN_PREFIX}bia:any` });
    expect(plan).toEqual({ lane: { from: "ana", to: "bia" }, move: null });
  });

  it("raia de prazo nao troca de raia", () => {
    const cells = { "today:s1": ["today:t1"], "later:s1": [] };
    const plan = planDrop({ ...args, base: cells, columns: cells, lockLane: true, cardId: "today:t1", overId: `${COLUMN_PREFIX}later:s1` });
    expect(plan).toBeNull();
  });
});

describe("closedByDefault", () => {
  // Estados padrao de projeto novo (migration 0013), com a etapa Completo.
  const states = [
    { id: "backlog", name: "Backlog", group: "backlog" },
    { id: "todo", name: "A fazer", group: "unstarted" },
    { id: "doing", name: "Em andamento", group: "started" },
    { id: "review", name: "Em revisão", group: "started" },
    { id: "complete", name: "Completo", group: "started" },
    { id: "done", name: "Concluída", group: "completed" },
    { id: "cancelled", name: "Cancelada", group: "cancelled" },
  ];
  const closed = (stateId: string | null) => closedByDefault({ stateId }, states);

  it("Completo fica aberta, como Em revisao", () => {
    expect(closed("complete")).toBe(false);
    expect(closed("review")).toBe(false);
  });
  it("so Concluida e Cancelada nascem recolhidas", () => {
    expect(states.filter((state) => closed(state.id)).map((state) => state.name)).toEqual(["Concluída", "Cancelada"]);
  });
  it("coluna sem estado (agrupada por outro campo) fica aberta", () => {
    expect(closed(null)).toBe(false);
    expect(closed("nao-existe")).toBe(false);
  });
});
