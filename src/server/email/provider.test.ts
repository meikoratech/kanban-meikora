import { afterEach, describe, expect, it, vi } from "vitest";
import { isEmailConfigured, sendEmail } from "./provider";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("provider", () => {
  it("so considera configurado com remetente e provedor", () => {
    vi.stubEnv("EMAIL_FROM", "");
    vi.stubEnv("MILLIONSEND_API_KEY", "ms_x");
    vi.stubEnv("MAILPIT_URL", "");
    expect(isEmailConfigured()).toBe(false);
    vi.stubEnv("EMAIL_FROM", "Kanban <avisos@x.test>");
    expect(isEmailConfigured()).toBe(true);
    vi.stubEnv("MILLIONSEND_API_KEY", "");
    expect(isEmailConfigured()).toBe(false);
  });

  it("no ambiente local, manda para o Mailpit com o remetente separado", async () => {
    vi.stubEnv("EMAIL_FROM", "Kanban Meikora <avisos@kanban.test>");
    vi.stubEnv("MAILPIT_URL", "http://127.0.0.1:54324");
    const fetch = vi.fn(async () => Response.json({ ID: "m1" }));
    vi.stubGlobal("fetch", fetch);

    expect(await sendEmail({ to: "membro@kanban.test", subject: "s", html: "h", text: "t", idempotencyKey: "k" })).toEqual({
      id: "m1",
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:54324/api/v1/send");
    expect(JSON.parse(init.body as string)).toMatchObject({
      From: { Name: "Kanban Meikora", Email: "avisos@kanban.test" },
      To: [{ Email: "membro@kanban.test" }],
    });
  });

  it("erro do Mailpit vira excecao para o worker reagendar", async () => {
    vi.stubEnv("EMAIL_FROM", "avisos@kanban.test");
    vi.stubEnv("MAILPIT_URL", "http://127.0.0.1:54324");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 500 })));
    await expect(sendEmail({ to: "a@x.test", subject: "s", html: "h", text: "t" })).rejects.toThrow("mailpit_500");
  });
});
