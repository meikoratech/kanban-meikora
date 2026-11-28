"use client";

import { Moon, Sun } from "lucide-react";
import { t } from "@/lib/strings-pt";

/** O tema vive na classe do <html>, definida antes da pintura em app/layout.tsx. */
export function ThemeToggle() {
  function toggle() {
    const dark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem("tema", dark ? "dark" : "light");
    } catch {
      // Sem armazenamento, o tema vale so ate recarregar.
    }
  }

  return (
    <button
      onClick={toggle}
      aria-label={t.nav.theme}
      title={t.nav.theme}
      className="flex size-8 items-center justify-center rounded-md hover:bg-sidebar-accent"
    >
      <Moon className="size-4 dark:hidden" aria-hidden />
      <Sun className="hidden size-4 dark:block" aria-hidden />
    </button>
  );
}
