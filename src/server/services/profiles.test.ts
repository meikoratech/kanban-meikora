import { describe, expect, it, vi } from "vitest";
import type { Db } from "./db";
import { updateOwnName } from "./profiles";

const userId = "a0000000-0000-4000-a000-000000000001";

function fakeDb(rows: unknown[], error: { code: string } | null = null) {
  const select = vi.fn().mockResolvedValue({ data: error ? null : rows, error });
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const updateUser = vi.fn().mockResolvedValue({ error: null });
  const db = { from: vi.fn(() => ({ update })), auth: { updateUser } } as unknown as Db;
  return { db, update, eq, updateUser };
}

describe("updateOwnName", () => {
  it("salva o nome limpo no perfil e no Auth", async () => {
    const { db, update, eq, updateUser } = fakeDb([{ id: userId }]);
    expect(await updateOwnName(db, { userId, fullName: "  Eduardo   Gomes " })).toEqual({
      ok: true,
      data: { fullName: "Eduardo Gomes" },
    });
    expect(update).toHaveBeenCalledWith({ full_name: "Eduardo Gomes" });
    expect(eq).toHaveBeenCalledWith("id", userId);
    expect(updateUser).toHaveBeenCalledWith({ data: { full_name: "Eduardo Gomes" } });
  });

  it("recusa nome vazio ou longo sem chamar o banco", async () => {
    const { db, update } = fakeDb([]);
    expect(await updateOwnName(db, { userId, fullName: "   " })).toEqual({ ok: false, error: "invalid" });
    expect(await updateOwnName(db, { userId, fullName: "x".repeat(121) })).toEqual({ ok: false, error: "invalid" });
    expect(update).not.toHaveBeenCalled();
  });

  it("zero linhas e recusa: a RLS so deixa mudar o proprio perfil", async () => {
    const { db, updateUser } = fakeDb([]);
    expect(await updateOwnName(db, { userId, fullName: "Ana" })).toEqual({ ok: false, error: "forbidden" });
    expect(updateUser).not.toHaveBeenCalled();
  });
});
