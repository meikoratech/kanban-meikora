import { describe, expect, it } from "vitest";
import { monthGrid } from "./task-calendar";

describe("monthGrid", () => {
  it("cobre o mes em semanas de segunda a domingo", () => {
    const weeks = monthGrid("2026-12-01");
    expect(weeks[0][0]).toBe("2026-11-30");
    expect(weeks.at(-1)?.at(-1)).toBe("2027-01-03");
    expect(weeks).toHaveLength(5);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
  });
  it("mes que comeca na segunda nao traz semana anterior", () => {
    expect(monthGrid("2026-06-01")[0][0]).toBe("2026-06-01");
  });
});
