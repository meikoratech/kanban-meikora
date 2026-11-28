import { describe, expect, it, vi } from "vitest";
import type { Db } from "./db";
import { saveInvitation } from "./members";

const workspaceId = "b0000000-0000-4000-a000-000000000001";

function fakeDb(result: { error: { code: string } | null }) {
  const upsert = vi.fn().mockResolvedValue(result);
  return { db: { from: vi.fn(() => ({ upsert })) } as unknown as Db, upsert };
}

describe("saveInvitation", () => {
  it("normaliza o e-mail e renova o convite", async () => {
    const { db, upsert } = fakeDb({ error: null });
    const result = await saveInvitation(db, "u1", { workspaceId, email: " Nova@Teste.COM", role: "member" });
    expect(result).toEqual({ ok: true, email: "nova@teste.com" });
    const [row, options] = upsert.mock.calls[0];
    expect(row).toMatchObject({ email: "nova@teste.com", invited_by: "u1", accepted_at: null, project_ids: [] });
    expect(options).toEqual({ onConflict: "workspace_id,email" });
  });

  it("nao chama o banco com entrada invalida", async () => {
    const { db, upsert } = fakeDb({ error: null });
    expect(await saveInvitation(db, "u1", { workspaceId, email: "x", role: "member" })).toEqual({ ok: false, error: "invalid" });
    expect(await saveInvitation(db, "u1", { workspaceId, email: "a@b.com", role: "root" })).toEqual({ ok: false, error: "invalid" });
    expect(await saveInvitation(db, "u1", { workspaceId: "1", email: "a@b.com", role: "member" })).toEqual({ ok: false, error: "invalid" });
    expect(upsert).not.toHaveBeenCalled();
  });

  it("traduz a recusa da RLS", async () => {
    const { db } = fakeDb({ error: { code: "42501" } });
    expect(await saveInvitation(db, "u1", { workspaceId, email: "a@b.com", role: "owner" })).toEqual({ ok: false, error: "forbidden" });
  });
});
