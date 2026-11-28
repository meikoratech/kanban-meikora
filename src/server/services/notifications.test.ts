import { describe, expect, it } from "vitest";
import { argsOf, fakeDb } from "./fake-db";
import { markNotifications } from "./notifications";

const id = "f0000000-0000-4000-a000-000000000001";

describe("markNotifications", () => {
  it("marca como lida e como nao lida", async () => {
    const read = fakeDb([{ data: [{ id }] }]);
    expect(await markNotifications(read.db, { ids: [id] })).toEqual({ ok: true, data: { count: 1 } });
    expect((argsOf(read.calls, "update")?.[0] as { read_at: string }).read_at).toEqual(expect.any(String));

    const unread = fakeDb([{ data: [{ id }] }]);
    await markNotifications(unread.db, { ids: [id], read: false });
    expect(argsOf(unread.calls, "update")?.[0]).toEqual({ read_at: null });
  });

  it("todas: so as nao lidas, e zero tambem e sucesso", async () => {
    const { db, calls } = fakeDb([{ data: [] }]);
    expect(await markNotifications(db, { all: true })).toEqual({ ok: true, data: { count: 0 } });
    expect(argsOf(calls, "is")).toEqual(["read_at", null]);
  });

  it("de outra pessoa volta zero linhas", async () => {
    const { db } = fakeDb([{ data: [] }]);
    expect(await markNotifications(db, { ids: [id] })).toEqual({ ok: false, error: "not_found" });
  });

  it("recusa entrada sem ids", async () => {
    const { db, from } = fakeDb([]);
    expect(await markNotifications(db, { ids: [] })).toEqual({ ok: false, error: "invalid" });
    expect(from).not.toHaveBeenCalled();
  });
});
