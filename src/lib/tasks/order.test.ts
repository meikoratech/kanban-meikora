import { describe, expect, it } from "vitest";
import { compareTasks, SORT_STEP, sortBetween } from "./order";

describe("sortBetween", () => {
  it("usa a media entre dois vizinhos", () => {
    expect(sortBetween(100, 200)).toBe(150);
  });
  it("anda um passo quando falta um vizinho", () => {
    expect(sortBetween(100, null)).toBe(100 + SORT_STEP);
    expect(sortBetween(null, 100)).toBe(100 - SORT_STEP);
  });
  it("comeca em um passo na coluna vazia", () => {
    expect(sortBetween(null, null)).toBe(SORT_STEP);
  });
});

describe("compareTasks", () => {
  it("empate decide pelo numero", () => {
    const tasks = [
      { sort_order: 5, sequence_id: 2 },
      { sort_order: 5, sequence_id: 1 },
      { sort_order: 1, sequence_id: 9 },
    ];
    expect(tasks.sort(compareTasks).map((task) => task.sequence_id)).toEqual([9, 1, 2]);
  });
});
