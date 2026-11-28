"use client";

import { useEffect, useRef, useState } from "react";
import { isReasonableDate } from "@/lib/dates";

const COMMIT_DELAY_MS = 700;

/**
 * Campo de data que so grava a data completa. O <input type="date"> avisa a cada
 * tecla: ao digitar o ano, "2" vira 0002-12-25, depois 0020, 0202... Gravar cada
 * um apagava a digitacao. Aqui o rascunho fica local e so sai quando a data e
 * plausivel (anos 2000 a 2100), apos uma pausa, ao sair do campo ou no Enter.
 * Limpar o campo grava na hora.
 */
export function DateField({
  value,
  onCommit,
  className,
  disabled,
  ...rest
}: {
  value: string | null;
  onCommit: (value: string | null) => void;
  className?: string;
  disabled?: boolean;
} & Omit<React.ComponentProps<"input">, "value" | "onChange" | "type" | "defaultValue">) {
  const [draft, setDraft] = useState(value ?? "");
  const [lastValue, setLastValue] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mudou por fora (outra pessoa, desfazer, Realtime): o campo acompanha.
  if (value !== lastValue) {
    setLastValue(value);
    setDraft(value ?? "");
  }

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function commit(next: string) {
    if (timer.current) clearTimeout(timer.current);
    if (next === (value ?? "")) return;
    if (!next) return onCommit(null);
    if (isReasonableDate(next)) onCommit(next);
  }

  return (
    <input
      {...rest}
      type="date"
      min="2000-01-01"
      max="2100-12-31"
      value={draft}
      disabled={disabled}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        if (timer.current) clearTimeout(timer.current);
        // Vazio de verdade (botao limpar, apagar tudo) grava na hora; vazio por data
        // incompleta (badInput) espera o resto da digitacao.
        if (!next) {
          if (!event.target.validity.badInput) commit("");
          return;
        }
        if (isReasonableDate(next)) timer.current = setTimeout(() => commit(next), COMMIT_DELAY_MS);
      }}
      onBlur={(event) => {
        const next = event.target.value;
        // Saiu com o campo apagado de proposito, ou com uma data completa.
        if (!next && event.target.validity.badInput) return setDraft(value ?? "");
        commit(next);
        if (next && !isReasonableDate(next)) setDraft(value ?? "");
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit(event.currentTarget.value);
      }}
      className={className}
    />
  );
}
