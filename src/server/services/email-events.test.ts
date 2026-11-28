import { describe, expect, it, vi } from "vitest";
import type { Db } from "./db";
import { recordEmailEvent } from "./email-events";

function fakeDb(error: { code: string } | null = null) {
  const insert = vi.fn().mockResolvedValue({ error });
  const db = { from: vi.fn(() => ({ insert })) } as unknown as Db;
  return { db, insert };
}

const bounce = {
  type: "email.bounced",
  created_at: "2026-11-06T12:00:00.000Z",
  data: { email_id: "prov-1", to: ["Ana@Exemplo.com"], bounce: { type: "Permanent", subType: "General" } },
};

describe("recordEmailEvent", () => {
  it("grava o bounce com o tipo e o id do provedor", async () => {
    const { db, insert } = fakeDb();
    const result = await recordEmailEvent(db, { webhookId: "msg_1", event: bounce });
    expect(result).toEqual({ ok: true, data: { recorded: true } });
    expect(insert).toHaveBeenCalledWith({
      webhook_id: "msg_1",
      type: "email.bounced",
      provider_id: "prov-1",
      to_email: "Ana@Exemplo.com",
      detail: "Permanent / General",
      occurred_at: "2026-11-06T12:00:00.000Z",
    });
  });

  it("ignora eventos que nao sao de entregabilidade", async () => {
    const { db, insert } = fakeDb();
    const result = await recordEmailEvent(db, { webhookId: "msg_2", event: { type: "email.delivered", data: {} } });
    expect(result).toEqual({ ok: true, data: { recorded: false } });
    expect(insert).not.toHaveBeenCalled();
  });

  it("entrega repetida conta como gravada", async () => {
    const { db } = fakeDb({ code: "23505" });
    expect(await recordEmailEvent(db, { webhookId: "msg_1", event: bounce })).toEqual({ ok: true, data: { recorded: true } });
  });

  it("recusa evento sem destinatario ou fora do formato", async () => {
    const { db } = fakeDb();
    expect(await recordEmailEvent(db, { webhookId: "m", event: { type: "email.failed", data: {} } })).toEqual({ ok: false, error: "invalid" });
    expect(await recordEmailEvent(db, { webhookId: "m", event: "x" })).toEqual({ ok: false, error: "invalid" });
  });
});
