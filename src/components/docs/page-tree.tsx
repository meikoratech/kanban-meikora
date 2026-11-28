"use client";

import { Menu } from "@base-ui/react/menu";
import { Archive, ArrowDown, ArrowUp, ChevronRight, FileText, FolderInput, MoreHorizontal, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import type { PageListItem } from "@/lib/docs/queries";
import { buildTree, descendantIds, flattenTree, type TreeNode } from "@/lib/docs/tree";
import { t } from "@/lib/strings-pt";
import { cn } from "@/lib/utils";

const strings = t.docs;
type Node = TreeNode<PageListItem>;

export type TreeActions = {
  create: (parentId: string | null) => void;
  rename: (page: PageListItem) => void;
  move: (pageId: string, parentId: string | null, index: number) => void;
  archive: (page: PageListItem) => void;
};

const itemClass = "flex min-h-8 w-full cursor-default items-center gap-2 rounded px-2 py-1 text-left text-sm outline-none data-[highlighted]:bg-muted";

function PageMenu({
  node,
  index,
  siblings,
  actions,
  onMove,
}: {
  node: Node;
  index: number;
  siblings: number;
  actions: TreeActions;
  onMove: (node: Node) => void;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={strings.actions(node.title)}
        className="flex size-6 shrink-0 items-center justify-center rounded opacity-60 hover:bg-muted hover:opacity-100 data-[popup-open]:bg-muted data-[popup-open]:opacity-100"
      >
        <MoreHorizontal className="size-3.5" aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={4} align="start" className="z-40">
          <Menu.Popup className="w-52 rounded-md border bg-popover p-1 text-popover-foreground shadow-lg outline-none">
            <Menu.Item className={itemClass} onClick={() => actions.create(node.id)}>
              <Plus className="size-3.5" aria-hidden /> {strings.newSubpage}
            </Menu.Item>
            <Menu.Item className={itemClass} onClick={() => actions.rename(node)}>
              <Pencil className="size-3.5" aria-hidden /> {strings.rename}
            </Menu.Item>
            <Menu.Item className={itemClass} onClick={() => onMove(node)}>
              <FolderInput className="size-3.5" aria-hidden /> {strings.move}
            </Menu.Item>
            <Menu.Item className={itemClass} disabled={index === 0} onClick={() => actions.move(node.id, node.parent_id, index - 1)}>
              <ArrowUp className="size-3.5" aria-hidden /> {t.common.moveUp}
            </Menu.Item>
            <Menu.Item
              className={itemClass}
              disabled={index === siblings - 1}
              onClick={() => actions.move(node.id, node.parent_id, index + 1)}
            >
              <ArrowDown className="size-3.5" aria-hidden /> {t.common.moveDown}
            </Menu.Item>
            <Menu.Separator className="my-1 h-px bg-border" />
            <Menu.Item className={cn(itemClass, "text-destructive")} onClick={() => actions.archive(node)}>
              <Archive className="size-3.5" aria-hidden /> {strings.archive}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Mover por lista: funciona com teclado e no celular, onde arrastar e ruim. */
function MoveDialog({
  node,
  pages,
  onCancel,
  onConfirm,
}: {
  node: Node;
  pages: PageListItem[];
  onCancel: () => void;
  onConfirm: (parentId: string | null) => void;
}) {
  const blocked = useMemo(() => descendantIds(pages, node.id), [pages, node.id]);
  const options = flattenTree(buildTree(pages)).filter((option) => !blocked.has(option.id));
  const [parent, setParent] = useState(node.parent_id ?? "");
  // No body: dentro da barra lateral, o "fixed" ficava preso a ela.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={strings.moveTitle(node.title)} className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[15dvh]">
      <form
        className="flex w-full max-w-sm flex-col gap-3 rounded-lg border bg-popover p-4 text-popover-foreground shadow-xl"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm(parent || null);
        }}
      >
        <h2 className="font-medium">{strings.moveTitle(node.title)}</h2>
        <select
          autoFocus
          value={parent}
          onChange={(event) => setParent(event.target.value)}
          className="h-9 rounded-md border bg-background px-2 text-sm"
        >
          <option value="">{strings.moveRoot}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {"  ".repeat(option.depth + 1)}
              {option.title}
            </option>
          ))}
        </select>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            {strings.cancel}
          </Button>
          <Button type="submit">{strings.moveConfirm}</Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

export function PageTree({
  pages,
  activeId,
  hrefFor,
  onOpen,
  canWrite,
  actions,
}: {
  pages: PageListItem[];
  activeId: string | null;
  hrefFor: (pageId: string) => string;
  onOpen: (pageId: string) => void;
  canWrite: boolean;
  actions: TreeActions;
}) {
  const roots = useMemo(() => buildTree(pages), [pages]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [moving, setMoving] = useState<Node | null>(null);

  function toggle(id: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function renderList(list: Node[]): React.ReactNode {
    return list.map((node, index) => {
      const open = !collapsed.has(node.id);
      const active = node.id === activeId;
      return (
        <li key={node.id} role="treeitem" aria-selected={active} aria-expanded={node.children.length ? open : undefined}>
          <div
            className={cn("group flex items-center gap-0.5 rounded pr-1 hover:bg-muted", active && "bg-accent text-accent-foreground")}
            style={{ paddingLeft: `${node.depth * 12}px` }}
          >
            {node.children.length > 0 ? (
              <button
                type="button"
                onClick={() => toggle(node.id)}
                aria-label={node.title}
                className="flex size-6 shrink-0 items-center justify-center rounded hover:bg-background/60"
              >
                <ChevronRight className={cn("size-3.5 transition-transform", open && "rotate-90")} aria-hidden />
              </button>
            ) : (
              <span className="flex size-6 shrink-0 items-center justify-center">
                <FileText className="size-3.5 text-muted-foreground" aria-hidden />
              </span>
            )}
            <Link
              href={hrefFor(node.id)}
              prefetch={false}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                event.preventDefault();
                onOpen(node.id);
              }}
              aria-current={active ? "page" : undefined}
              className="min-w-0 flex-1 truncate py-1 text-sm"
            >
              {node.title}
            </Link>
            {canWrite && (
              <PageMenu node={node} index={index} siblings={list.length} actions={actions} onMove={setMoving} />
            )}
          </div>
          {open && node.children.length > 0 && <ul role="group">{renderList(node.children)}</ul>}
        </li>
      );
    });
  }

  return (
    <nav aria-label={strings.tree} className="flex flex-col gap-2">
      {canWrite && (
        <Button size="sm" variant="outline" className="justify-start" onClick={() => actions.create(null)}>
          <Plus aria-hidden /> {strings.newPage}
        </Button>
      )}
      {pages.length === 0 ? (
        <p className="px-2 text-sm text-muted-foreground">{strings.empty}</p>
      ) : (
        <ul role="tree" aria-label={strings.tree} className="flex flex-col">
          {renderList(roots)}
        </ul>
      )}
      {moving && (
        <MoveDialog
          node={moving}
          pages={pages}
          onCancel={() => setMoving(null)}
          onConfirm={(parentId) => {
            const siblings = pages.filter((page) => page.parent_id === parentId && page.id !== moving.id).length;
            actions.move(moving.id, parentId, siblings);
            setMoving(null);
          }}
        />
      )}
    </nav>
  );
}
