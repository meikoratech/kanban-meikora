/** Arvore de paginas e posicao entre irmas. Usado pela web, pelo MCP e pelo servico. */

export type TreePage = { id: string; parent_id: string | null; title: string; sort_order: number };
export type TreeNode<T extends TreePage> = T & { depth: number; children: TreeNode<T>[] };

const bySortOrder = (a: TreePage, b: TreePage) => a.sort_order - b.sort_order || a.title.localeCompare(b.title, "pt-BR");

/**
 * Monta a arvore. Pagina cuja mae nao esta na lista (arquivada ou sem acesso) vai
 * para a raiz, para nunca sumir.
 */
export function buildTree<T extends TreePage>(pages: T[]): TreeNode<T>[] {
  const nodes = new Map<string, TreeNode<T>>(pages.map((page) => [page.id, { ...page, depth: 0, children: [] }]));
  const roots: TreeNode<T>[] = [];
  for (const node of nodes.values()) {
    const parent = node.parent_id ? nodes.get(node.parent_id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const visit = (list: TreeNode<T>[], depth: number, seen: Set<string>) => {
    list.sort(bySortOrder);
    for (const node of list) {
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      node.depth = depth;
      visit(node.children, depth + 1, seen);
    }
  };
  visit(roots, 0, new Set());
  return roots;
}

/** A arvore em ordem de leitura, com a profundidade de cada pagina. */
export function flattenTree<T extends TreePage>(roots: TreeNode<T>[]): TreeNode<T>[] {
  const out: TreeNode<T>[] = [];
  const walk = (list: TreeNode<T>[]) => {
    for (const node of list) {
      out.push(node);
      walk(node.children);
    }
  };
  walk(roots);
  return out;
}

/** A pagina e todas as descendentes: nao pode virar mae de si mesma. */
export function descendantIds<T extends TreePage>(pages: T[], id: string): Set<string> {
  const ids = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const page of pages) {
      if (page.parent_id && ids.has(page.parent_id) && !ids.has(page.id)) {
        ids.add(page.id);
        grew = true;
      }
    }
  }
  return ids;
}

/** Caminho da raiz ate a pagina, para o MCP e o titulo da tela. */
export function pathOf<T extends TreePage>(pages: T[], id: string): T[] {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const path: T[] = [];
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }
  return path;
}

/** `sort_order` para entrar na posicao `index` entre as irmas (ja sem a propria pagina). */
export function sortOrderAt(siblings: { sort_order: number }[], index: number): number {
  const sorted = [...siblings].sort((a, b) => a.sort_order - b.sort_order);
  if (sorted.length === 0) return 1;
  const at = Math.max(0, Math.min(index, sorted.length));
  if (at === 0) return sorted[0].sort_order - 1;
  if (at === sorted.length) return sorted[sorted.length - 1].sort_order + 1;
  return (sorted[at - 1].sort_order + sorted[at].sort_order) / 2;
}
