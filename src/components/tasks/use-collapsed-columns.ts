"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Colunas recolhidas do board, por projeto, guardadas neste navegador. Concluida e
 * Cancelada comecam recolhidas; o que a pessoa escolhe fica por cima do padrao.
 */
export function useCollapsedColumns(projectId: string) {
  const storageKey = `kanban:colunas:${projectId}`;
  const [choices, setChoices] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- le o storage so depois de montar, sem divergir do HTML do servidor
      if (saved) setChoices(JSON.parse(saved) as Record<string, boolean>);
    } catch {
      // Storage indisponivel ou valor invalido: segue o padrao.
    }
  }, [storageKey]);

  const isCollapsed = useCallback(
    (columnKey: string, collapsedByDefault: boolean) => choices[columnKey] ?? collapsedByDefault,
    [choices],
  );

  const toggle = useCallback(
    (columnKey: string, collapsedByDefault: boolean) => {
      setChoices((current) => {
        const next = { ...current, [columnKey]: !(current[columnKey] ?? collapsedByDefault) };
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Sem storage: vale ate recarregar.
        }
        return next;
      });
    },
    [storageKey],
  );

  return { isCollapsed, toggle };
}
