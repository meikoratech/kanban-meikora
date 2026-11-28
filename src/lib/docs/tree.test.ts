import { describe, expect, it } from "vitest";
import { buildTree, descendantIds, flattenTree, pathOf, sortOrderAt } from "./tree";

const page = (id: string, parent_id: string | null, sort_order: number, title = id) => ({ id, parent_id, sort_order, title });

describe("buildTree e flattenTree", () => {
  it("aninha e ordena pela posicao", () => {
    const pages = [page("b", null, 2), page("a", null, 1), page("a2", "a", 2), page("a1", "a", 1), page("x", "a1", 1)];
    const flat = flattenTree(buildTree(pages));
    expect(flat.map((node) => `${node.id}:${node.depth}`)).toEqual(["a:0", "a1:1", "x:2", "a2:1", "b:0"]);
  });

  it("pagina sem a mae na lista vai para a raiz", () => {
    const flat = flattenTree(buildTree([page("filha", "arquivada", 1), page("raiz", null, 2)]));
    expect(flat.map((node) => node.id)).toEqual(["filha", "raiz"]);
  });
});

describe("descendantIds e pathOf", () => {
  const pages = [page("a", null, 1), page("b", "a", 1), page("c", "b", 1), page("d", null, 2)];

  it("junta a pagina e todas as descendentes", () => {
    expect([...descendantIds(pages, "a")].sort()).toEqual(["a", "b", "c"]);
    expect([...descendantIds(pages, "d")]).toEqual(["d"]);
  });

  it("monta o caminho da raiz ate a pagina", () => {
    expect(pathOf(pages, "c").map((node) => node.id)).toEqual(["a", "b", "c"]);
  });
});

describe("sortOrderAt", () => {
  const siblings = [{ sort_order: 3 }, { sort_order: 1 }, { sort_order: 2 }];

  it("entra no inicio, no meio e no fim", () => {
    expect(sortOrderAt([], 0)).toBe(1);
    expect(sortOrderAt(siblings, 0)).toBe(0);
    expect(sortOrderAt(siblings, 1)).toBe(1.5);
    expect(sortOrderAt(siblings, 3)).toBe(4);
    expect(sortOrderAt(siblings, 99)).toBe(4);
  });
});
