"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { t } from "@/lib/strings-pt";
import { cn } from "@/lib/utils";
import { KanbanLogo } from "./kanban-logo";

export function AppShell({
  sidebar,
  mobileHeader,
  children,
}: {
  sidebar: React.ReactNode;
  mobileHeader?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // Navegar fecha o menu do celular.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col md:flex-row">
      <header className="flex items-center gap-2 border-b p-2 md:hidden">
        <button
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={open ? t.nav.closeMenu : t.nav.menu}
          className="flex size-9 items-center justify-center rounded-md hover:bg-muted"
        >
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </button>
        <KanbanLogo />
        {mobileHeader}
      </header>
      <aside
        className={cn(
          "w-full shrink-0 flex-col border-b bg-sidebar p-3 text-sidebar-foreground md:flex md:w-56 md:border-r md:border-b-0",
          open ? "flex max-h-[70dvh]" : "hidden",
        )}
      >
        {sidebar}
      </aside>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">{children}</main>
    </div>
  );
}

export function SidebarLink({
  href,
  match,
  exact,
  children,
}: {
  href: string;
  match?: string;
  exact?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const target = match ?? href;
  const active = exact ? pathname === target : pathname === target || pathname.startsWith(`${target}/`);
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex min-h-8 items-center gap-2 rounded-md px-2 transition-colors hover:bg-sidebar-accent",
        active &&
          "bg-sidebar-accent font-medium before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-primary [&>svg]:text-primary",
      )}
    >
      {children}
    </Link>
  );
}
