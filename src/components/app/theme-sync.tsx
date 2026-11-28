"use client";

import { useEffect } from "react";

/**
 * Reaplica o tema salvo. O script do layout raiz roda antes da pintura, mas quando o
 * React refaz o <html> no navegador (a 404 de dentro do app faz isso), a classe se perde.
 */
export function ThemeSync() {
  useEffect(() => {
    try {
      const saved = localStorage.getItem("tema");
      const dark = saved === "dark" || (!saved && matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.classList.toggle("dark", dark);
    } catch {
      // Sem armazenamento: fica o que o script inicial decidiu.
    }
  }, []);
  return null;
}
