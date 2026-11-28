import { describe, expect, it } from "vitest";
import { argsOf, fakeDb } from "./fake-db";
import { getPreferences, updatePreferences } from "./notification-preferences";

const user = "a0000000-0000-4000-a000-000000000001";
const prefs = {
  email_assigned: true,
  email_state_changed: true,
  email_commented: false,
  email_mentioned: false,
  email_due_reminders: false,
  daily_digest: false,
};

describe("preferencias de e-mail", () => {
  it("le a linha da pessoa", async () => {
    const { db, calls } = fakeDb([{ data: prefs }]);
    expect(await getPreferences(db, user)).toEqual({ ok: true, data: prefs });
    expect(argsOf(calls, "eq")).toEqual(["user_id", user]);
  });

  it("grava as seis chaves", async () => {
    const { db, calls } = fakeDb([{ data: [{ user_id: user }] }]);
    expect(await updatePreferences(db, user, { ...prefs, daily_digest: true })).toEqual({ ok: true });
    expect(argsOf(calls, "update")?.[0]).toEqual({ ...prefs, daily_digest: true });
  });

  it("recusa chave faltando ou extra", async () => {
    const { db, from } = fakeDb([]);
    const incompleto: Partial<typeof prefs> = { ...prefs };
    delete incompleto.daily_digest;
    expect(await updatePreferences(db, user, incompleto)).toEqual({ ok: false, error: "invalid" });
    expect(from).not.toHaveBeenCalled();
  });

  it("linha de outra pessoa volta zero linhas", async () => {
    const { db } = fakeDb([{ data: [] }]);
    expect(await updatePreferences(db, user, prefs)).toEqual({ ok: false, error: "forbidden" });
  });
});
