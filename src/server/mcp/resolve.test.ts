import { describe, expect, it } from "vitest";
import { fakeDb } from "@/server/services/fake-db";
import { paginate, ToolError } from "./kit";
import { listOptions, matchAssignable, matchPage, matchNamed, matchPerson, resolveProject, resolveTask, type Person } from "./resolve";

const ana: Person = { userId: "u1", name: "Ana Silva", email: "ana@x.com", hasAccess: true };
const anaB: Person = { userId: "u2", name: "Ana Souza", email: "souza@x.com", hasAccess: true };
const pedro: Person = { userId: "u3", name: "Pedro Rocha", email: "pedro@x.com", hasAccess: false };
const people = [ana, anaB, pedro];

describe("matchPerson", () => {
  it("acha por e-mail, nome, parte do nome e me", () => {
    expect(matchPerson(people, "ANA@x.com", "u3")).toBe(ana);
    expect(matchPerson(people, "ana silva", "u3")).toBe(ana);
    expect(matchPerson(people, "pedro", "u1")).toBe(pedro);
    expect(matchPerson(people, "me", "u2")).toBe(anaB);
  });

  it("nome ambiguo pede o e-mail e mostra as opcoes", () => {
    expect(() => matchPerson(people, "Ana", "u3")).toThrow("Ana Silva (ana@x.com), Ana Souza (souza@x.com). Use o e-mail");
  });

  it("nome que nao existe lista as pessoas", () => {
    expect(() => matchPerson(people, "Bia", "u3")).toThrow(/pessoa 'Bia' não encontrada; opções: Ana Silva/);
  });
});

describe("matchAssignable", () => {
  it("quem esta fora do projeto nao recebe task, e o erro diz o que fazer", () => {
    expect(() => matchAssignable(people, "pedro", "u1", "WEB")).toThrow(/Pedro Rocha não tem acesso ao projeto WEB.*admin do projeto/);
    expect(matchAssignable(people, "ana silva", "u3", "WEB")).toBe(ana);
  });
});

describe("matchNamed", () => {
  const states = [{ id: "1", name: "Em revisão" }, { id: "2", name: "A fazer" }];

  it("ignora maiuscula e acento", () => {
    expect(matchNamed(states, "EM REVISAO", "estado", "WEB").id).toBe("1");
  });

  it("lista as opcoes", () => {
    expect(() => matchNamed(states, "Feito", "estado", "WEB")).toThrow("estado 'Feito' não existe em WEB; opções: Em revisão, A fazer");
  });
});

describe("resolveProject", () => {
  const rows = [
    { id: "p1", identifier: "OKN", name: "Okan", archived_at: null },
    { id: "p2", identifier: "WEB", name: "Site", archived_at: null },
    { id: "p3", identifier: "OLD", name: "Velho", archived_at: "2026-01-01" },
  ];

  it("erro com as opcoes, sem as arquivadas", async () => {
    const { db } = fakeDb([{ data: rows }]);
    await expect(resolveProject(db, "w", "WEBB")).rejects.toThrow("projeto 'WEBB' não existe ou você não tem acesso; opções: OKN, WEB");
  });

  it("aceita minuscula", async () => {
    const { db } = fakeDb([{ data: rows }]);
    expect(await resolveProject(db, "w", " web ")).toEqual({ id: "p2", identifier: "WEB", name: "Site" });
  });

  it("projeto arquivado diz como restaurar", async () => {
    const { db } = fakeDb([{ data: rows }]);
    await expect(resolveProject(db, "w", "OLD")).rejects.toThrow(/arquivado/);
  });

  it("fora do projeto a RLS nao devolve nada, e ele nao aparece nas opcoes", async () => {
    const { db } = fakeDb([{ data: [] }]);
    await expect(resolveProject(db, "w", "WEB")).rejects.toThrow("opções: nenhuma disponível para você");
  });
});

describe("resolveTask", () => {
  it("recusa UUID e formato errado", async () => {
    const { db, from } = fakeDb([]);
    await expect(resolveTask(db, "w", "e0000000-0000-4000-a000-000000000001")).rejects.toThrow("Use o formato WEB-12");
    expect(from).not.toHaveBeenCalled();
  });

  it("task que nao existe sugere a busca", async () => {
    const { db } = fakeDb([{ data: [{ id: "p", identifier: "WEB", name: "x", archived_at: null }] }, { data: null }]);
    await expect(resolveTask(db, "w", "web-99")).rejects.toThrow(/task WEB-99 não existe.*search_tasks/);
  });
});

describe("listOptions", () => {
  it("corta listas longas", () => {
    const many = Array.from({ length: 30 }, (_, index) => `P${index}`);
    expect(listOptions(many)).toMatch(/P24 e mais 5$/);
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 30 }, (_, index) => index);

  it("no maximo 25 e nextCursor", () => {
    const first = paginate(items);
    expect(first.page).toHaveLength(25);
    expect(first.total).toBe(30);
    expect(first.nextCursor).toBe("25");
    const second = paginate(items, first.nextCursor ?? undefined);
    expect(second.page).toEqual([25, 26, 27, 28, 29]);
    expect(second.nextCursor).toBeNull();
  });

  it("cursor invalido diz o que fazer", () => {
    expect(() => paginate(items, "abc")).toThrow(ToolError);
    expect(() => paginate(items, "-1")).toThrow(/sem cursor/);
  });
});

describe("matchPage", () => {
  const pages = [
    { id: "10000000-0000-4000-a000-000000000001", parent_id: null, title: "Guias", sort_order: 1 },
    { id: "10000000-0000-4000-a000-000000000002", parent_id: "10000000-0000-4000-a000-000000000001", title: "Notas", sort_order: 1 },
    { id: "10000000-0000-4000-a000-000000000003", parent_id: null, title: "Notas", sort_order: 2 },
  ];

  it("acha pelo id e pelo titulo", () => {
    expect(matchPage(pages, "10000000-0000-4000-A000-000000000003", "WEB").title).toBe("Notas");
    expect(matchPage(pages, " guias ", "WEB").id).toBe("10000000-0000-4000-a000-000000000001");
  });

  it("titulo repetido pede o id e mostra o caminho", () => {
    expect(() => matchPage(pages, "notas", "WEB")).toThrow(/Guias \/ Notas \(page_id 10000000-0000-4000-a000-000000000002\)/);
  });
});
