import { describe, expect, it } from "vitest";
import { addDays, daysUntil, dueBucket, isReasonableDate, endOfWeek, formatDueDate, isOverdue, timeAgo, todayIso } from "./dates";

describe("datas", () => {
  it("usa o dia de Sao Paulo, nao o de UTC", () => {
    expect(todayIso(new Date("2026-11-05T02:00:00Z"))).toBe("2026-11-04");
  });
  it("formata sem deslocar o dia", () => {
    expect(formatDueDate("2026-11-05")).toMatch(/^05 de nov/);
  });
  it("atrasada so se o prazo passou e a task nao foi concluida", () => {
    const now = new Date("2026-11-05T15:00:00Z");
    expect(isOverdue("2026-11-04", null, now)).toBe(true);
    expect(isOverdue("2026-11-05", null, now)).toBe(false);
    expect(isOverdue("2026-11-04", "2026-11-04T00:00:00Z", now)).toBe(false);
    expect(isOverdue(null, null, now)).toBe(false);
  });
});

describe("faixas de prazo", () => {
  it("soma dias atravessando o mes", () => {
    expect(addDays("2026-11-28", 5)).toBe("2026-12-03");
  });
  it("a semana termina no domingo", () => {
    expect(endOfWeek("2026-11-05")).toBe("2026-11-08"); // quinta
    expect(endOfWeek("2026-11-08")).toBe("2026-11-08"); // domingo
    expect(endOfWeek("2026-11-09")).toBe("2026-11-15"); // segunda
  });
  it("separa as faixas", () => {
    const today = "2026-11-05";
    expect(dueBucket(null, today, true)).toBe("none");
    expect(dueBucket("2026-11-04", today, true)).toBe("overdue");
    expect(dueBucket("2026-11-05", today, true)).toBe("today");
    expect(dueBucket("2026-11-08", today, true)).toBe("week");
    expect(dueBucket("2026-11-09", today, true)).toBe("later");
  });
  it("task encerrada com prazo antigo nao esta atrasada", () => {
    expect(dueBucket("2026-11-04", "2026-11-05", false)).toBe("past");
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-11-06T12:00:00Z");
  it("fala como gente", () => {
    expect(timeAgo("2026-11-06T11:59:50Z", now)).toBe("agora");
    expect(timeAgo("2026-11-06T11:55:00Z", now)).toBe("há 5 minutos");
    expect(timeAgo("2026-11-06T09:00:00Z", now)).toBe("há 3 horas");
    expect(timeAgo("2026-11-05T12:00:00Z", now)).toBe("ontem");
  });
});

describe("dias ate o prazo", () => {
  it("conta pelo calendario, inclusive na virada do mes", () => {
    expect(daysUntil("2026-11-09", "2026-11-09")).toBe(0);
    expect(daysUntil("2026-11-10", "2026-11-09")).toBe(1);
    expect(daysUntil("2026-11-08", "2026-11-09")).toBe(-1);
    expect(daysUntil("2026-12-01", "2026-11-30")).toBe(1);
  });
});

describe("data plausivel", () => {
  it("aceita datas completas de 2000 a 2100", () => {
    expect(isReasonableDate("2026-12-25")).toBe(true);
    expect(isReasonableDate("2000-01-01")).toBe(true);
    expect(isReasonableDate("2100-12-31")).toBe(true);
  });
  it("recusa o que aparece no meio da digitacao e datas que nao existem", () => {
    expect(isReasonableDate("0002-12-25")).toBe(false);
    expect(isReasonableDate("0202-12-25")).toBe(false);
    expect(isReasonableDate("2026-02-30")).toBe(false);
    expect(isReasonableDate("")).toBe(false);
  });
});
