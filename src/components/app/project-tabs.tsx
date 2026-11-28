"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { t } from "@/lib/strings-pt";
import { cn } from "@/lib/utils";

export function ProjectTabs({ identifier }: { identifier: string }) {
  const pathname = usePathname();
  const tabs = [
    { href: `/p/${identifier}/tasks`, label: t.projects.tabs.tasks },
    { href: `/p/${identifier}/docs`, label: t.projects.tabs.docs },
    { href: `/p/${identifier}/settings`, label: t.projects.tabs.settings },
  ];
  return (
    <nav className="flex gap-4 text-sm">
      {tabs.map((tab) => {
        const active = pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            prefetch={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 border-transparent pb-2 text-muted-foreground hover:text-foreground",
              active && "border-foreground font-medium text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
