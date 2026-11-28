import { vi } from "vitest";
import type { Db } from "./db";

type Reply = { data?: unknown; error?: { code: string } | null };
export type Call = { table: string; method: string; args: unknown[] };

/**
 * Cliente falso para os testes de servico. Cada `from` consome a proxima resposta
 * da fila, e cada chamada da cadeia fica registrada para conferir o que foi enviado.
 */
export function fakeDb(replies: Reply[], storageReplies: Reply[] = []) {
  const calls: Call[] = [];
  const queue = [...replies];
  const storageQueue = [...storageReplies];

  const from = vi.fn((table: string) => {
    const reply = queue.shift() ?? { data: [], error: null };
    const builder: Record<string, unknown> = {};
    const chain = new Proxy(builder, {
      get(_target, prop: string) {
        if (prop === "then") {
          return (resolve: (value: Reply) => void) => resolve({ data: reply.data ?? null, error: reply.error ?? null });
        }
        return (...args: unknown[]) => {
          calls.push({ table, method: prop, args });
          return chain;
        };
      },
    });
    return chain;
  });

  // Storage: cada metodo consome a proxima resposta da sua fila.
  const storage = {
    from: (bucket: string) =>
      new Proxy(
        {},
        {
          get: (_target, method: string) =>
            async (...args: unknown[]) => {
              calls.push({ table: `storage:${bucket}`, method, args });
              const reply = storageQueue.shift() ?? { data: null, error: null };
              return { data: reply.data ?? null, error: reply.error ?? null };
            },
        },
      ),
  };

  return { db: { from, storage } as unknown as Db, calls, from };
}

export const argsOf = (calls: Call[], method: string) => calls.find((call) => call.method === method)?.args;
