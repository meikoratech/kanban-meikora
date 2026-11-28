import { describe, expect, it } from "vitest";
import { readWebhookHeaders, signWebhook, verifyWebhook } from "./standard";

// Vetor do proprio spec do Standard Webhooks.
const secret = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
const id = "msg_p5jXN8AQM9LWM0D4loKWxJek";
const timestamp = "1614265330";
const body = '{"test": 2432232314}';
const now = 1614265330 * 1000;

describe("verifyWebhook", () => {
  it("bate com o vetor do spec", async () => {
    expect(await signWebhook(secret, id, timestamp, body)).toBe("g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=");
  });

  it("aceita a assinatura certa, nos formatos do Supabase e do MillionSend", async () => {
    const signature = `v1,${await signWebhook(secret, id, timestamp, body)}`;
    expect(await verifyWebhook(secret, { id, timestamp, signature }, body, now)).toBe(true);
    expect(await verifyWebhook(`v1,${secret}`, { id, timestamp, signature }, body, now)).toBe(true);
  });

  it("aceita qualquer uma das assinaturas durante a troca do segredo", async () => {
    const signature = `v1,outra v1,${await signWebhook(secret, id, timestamp, body)}`;
    expect(await verifyWebhook(secret, { id, timestamp, signature }, body, now)).toBe(true);
  });

  it("recusa corpo mexido, horario velho, segredo errado e cabecalho faltando", async () => {
    const signature = `v1,${await signWebhook(secret, id, timestamp, body)}`;
    expect(await verifyWebhook(secret, { id, timestamp, signature }, `${body} `, now)).toBe(false);
    expect(await verifyWebhook(secret, { id, timestamp, signature }, body, now + 6 * 60 * 1000)).toBe(false);
    expect(await verifyWebhook("whsec_b3V0cm8tc2VncmVkby1kZS10ZXN0ZQ==", { id, timestamp, signature }, body, now)).toBe(false);
    expect(await verifyWebhook(undefined, { id, timestamp, signature }, body, now)).toBe(false);
    expect(await verifyWebhook(secret, null, body, now)).toBe(false);
    expect(await verifyWebhook(secret, { id, timestamp, signature: "v2,abc" }, body, now)).toBe(false);
  });

  it("le os cabecalhos webhook-* e, na falta, svix-*", () => {
    const headers = new Headers({ "svix-id": "a", "svix-timestamp": "1", "svix-signature": "v1,x" });
    expect(readWebhookHeaders(headers)).toEqual({ id: "a", timestamp: "1", signature: "v1,x" });
    expect(readWebhookHeaders(new Headers())).toBeNull();
  });
});
