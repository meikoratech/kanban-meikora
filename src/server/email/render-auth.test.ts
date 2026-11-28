import { describe, expect, it } from "vitest";
import { InvalidEmailError, renderAuthEmail } from "./render";

const app = "https://app.test/";

describe("renderAuthEmail", () => {
  it("convite leva o token_hash para /accept-invite", async () => {
    const email = await renderAuthEmail({ email_action_type: "invite", token: "12345678", token_hash: "abc+/=" }, app);
    expect(email?.subject).toBe("Você foi convidado para o Kanban Meikora");
    expect(email?.html).toContain('href="https://app.test/accept-invite?token_hash=abc%2B%2F%3D"');
    expect(email?.text).toContain("Aceitar convite: https://app.test/accept-invite?token_hash=abc%2B%2F%3D");
    expect(email?.html).not.toContain("settings/notifications");
  });

  it("recuperação leva o token_hash para /reset-password", async () => {
    const email = await renderAuthEmail({ email_action_type: "recovery", token: "1", token_hash: "h" }, app);
    expect(email?.subject).toBe("Redefinição de senha do Kanban Meikora");
    expect(email?.html).toContain('href="https://app.test/reset-password?token_hash=h"');
  });

  it("reautenticação manda só o código", async () => {
    const email = await renderAuthEmail({ email_action_type: "reauthentication", token: "87654321", token_hash: "" }, app);
    expect(email?.text).toContain("87654321");
    expect(email?.html).not.toContain("token_hash");
  });

  it("avisos do Auth não geram e-mail", async () => {
    expect(await renderAuthEmail({ email_action_type: "password_changed_notification" }, app)).toBeNull();
  });

  it("sem token_hash, recusa", async () => {
    await expect(renderAuthEmail({ email_action_type: "invite", token: "1" }, app)).rejects.toBeInstanceOf(InvalidEmailError);
    await expect(renderAuthEmail({}, app)).rejects.toBeInstanceOf(InvalidEmailError);
  });
});
