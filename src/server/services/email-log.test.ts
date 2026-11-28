import { describe, expect, it } from "vitest";
import { listEmailLog } from "./email-log";
import { argsOf, fakeDb } from "./fake-db";

const row = {
  id: "1",
  to_email: "a@x.test",
  template: "task_assigned",
  payload: { identifier: "WEB-1", title: "Home" },
  status: "failed",
  attempts: 2,
  last_error: "rate_limit_exceeded",
  created_at: "2026-11-06T12:00:00Z",
  sent_at: null,
  next_attempt_at: "2026-11-06T12:04:00Z",
};

describe("listEmailLog", () => {
  it("por padrao mostra so o que nao saiu", async () => {
    const { db, calls } = fakeDb([{ data: [row] }]);
    const result = await listEmailLog(db, {});
    expect(argsOf(calls, "neq")).toEqual(["status", "sent"]);
    expect(result).toEqual({
      ok: true,
      data: [
        expect.objectContaining({ identifier: "WEB-1", title: "Home", status: "failed", lastError: "rate_limit_exceeded" }),
      ],
    });
  });

  it("todos nao filtra, e resumo sem task fica sem identificador", async () => {
    const { db, calls } = fakeDb([{ data: [{ ...row, template: "daily_digest", payload: { date: "x" } }] }]);
    const result = await listEmailLog(db, { filter: "all" });
    expect(argsOf(calls, "neq")).toBeUndefined();
    expect(result.ok && result.data[0].identifier).toBeNull();
  });
});
