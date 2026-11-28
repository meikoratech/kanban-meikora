import { describe, expect, it, vi } from "vitest";
import { InvalidEmailError } from "@/server/email/render";
import { processEmailQueue } from "./email-queue";
import { fakeDb } from "./fake-db";

const now = () => new Date("2026-11-06T12:00:00.000Z");
const job = (id: string) => ({ id, to_email: `${id}@x.test`, template: "task_assigned", payload: { id } });
const rendered = { subject: "s", html: "<p>h</p>", text: "t" };

describe("processEmailQueue", () => {
  it("reserva so o que ainda esta elegivel e marca o envio", async () => {
    const { db, calls } = fakeDb([{ data: [{ id: "a" }, { id: "b" }] }, { data: [job("a")] }, { data: null }]);
    const send = vi.fn(async () => ({ id: "prov-a" }));
    const result = await processEmailQueue(db, {}, { render: async () => rendered, send, now });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0, skipped: 0 });
    const update = calls.filter((call) => call.method === "update");
    expect(update[0].args[0]).toEqual({ status: "sending" });
    expect(calls.filter((call) => call.method === "lte").map((call) => call.args)).toEqual([
      ["next_attempt_at", "2026-11-06T12:00:00.000Z"],
      ["next_attempt_at", "2026-11-06T12:00:00.000Z"],
    ]);
    expect(send).toHaveBeenCalledWith({ to: "a@x.test", ...rendered, idempotencyKey: "a" });
    expect(update[1].args[0]).toEqual({ status: "sent", provider_id: "prov-a" });
  });

  it("fila vazia nao reserva nada", async () => {
    const { db, from } = fakeDb([{ data: [] }]);
    const send = vi.fn();
    expect(await processEmailQueue(db, {}, { render: async () => rendered, send, now })).toEqual({
      claimed: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
    });
    expect(from).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("falha do provedor reagenda, e payload invalido e descartado", async () => {
    const { db, calls } = fakeDb([
      { data: [{ id: "a" }, { id: "b" }] },
      { data: [job("a"), job("b")] },
      { data: null },
      { data: null },
    ]);
    const render = vi.fn(async (_template: string, payload: unknown) => {
      if ((payload as { id: string }).id === "b") throw new InvalidEmailError("payload inválido");
      return rendered;
    });
    const send = vi.fn(async () => {
      throw new Error("rate_limit_exceeded: tente depois");
    });
    const result = await processEmailQueue(db, {}, { render, send, now });

    expect(result).toEqual({ claimed: 2, sent: 0, failed: 1, skipped: 1 });
    const marks = calls.filter((call) => call.method === "update").slice(1).map((call) => call.args[0]);
    expect(marks).toContainEqual({ status: "failed", last_error: "rate_limit_exceeded: tente depois" });
    expect(marks).toContainEqual({ status: "skipped", last_error: "payload inválido" });
  });

  it("erro ao ler a fila sobe para a rota", async () => {
    const { db } = fakeDb([{ error: { code: "XX000" } }]);
    await expect(processEmailQueue(db, {}, { render: async () => rendered, send: vi.fn(), now })).rejects.toThrow("XX000");
  });
});
