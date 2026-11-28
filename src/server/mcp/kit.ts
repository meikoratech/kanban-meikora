import type { AuthInfo, McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import type { Db } from "@/server/services/db";
import { registerMcpCall } from "@/server/services/rate-limit";
import type { ServiceError } from "@/server/services/result";

/** Erro que o Claude le: sempre diz o que fazer em seguida. */
export class ToolError extends Error {}

export const PAGE_SIZE = 25;

/** O cursor e a posicao na lista. Quem chama so devolve o `nextCursor` recebido. */
export function paginate<T>(items: T[], cursor?: string) {
  const start = cursor === undefined ? 0 : Number(cursor);
  if (!Number.isInteger(start) || start < 0) {
    throw new ToolError(`cursor '${cursor}' inválido. Repita a chamada sem cursor para começar do início.`);
  }
  const end = start + PAGE_SIZE;
  return { page: items.slice(start, end), total: items.length, nextCursor: end < items.length ? String(end) : null };
}

/** Traduz a recusa de um servico. O padrao cobre o que nao depende da tool. */
export function explain(error: ServiceError, messages: Partial<Record<ServiceError, string>>): ToolError {
  const fallback: Record<ServiceError, string> = {
    invalid: "Dados recusados. Confira os campos e tente de novo.",
    forbidden: "Você não tem permissão para isso neste projeto. Peça acesso a um admin do projeto.",
    conflict: "Conflito com o estado atual. Leia de novo os dados e tente outra vez.",
    not_found: "Não encontrado. Confira o identificador com search_tasks ou list_projects.",
    failed: "Falha temporária. Tente de novo em instantes. Se era uma escrita, confira antes com get_task.",
  };
  return new ToolError(messages[error] ?? fallback[error]);
}

export type ToolContext = { db: Db; userId: string };
export type CreateDb = (token: string) => Db;

type ToolConfig<S extends z.ZodObject> = {
  title: string;
  description: string;
  inputSchema: S;
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: false };
};

const errorResult = (message: string) => ({ isError: true, content: [{ type: "text" as const, text: message }] });

/**
 * Tudo o que toda tool faz: usar o token da pessoa (a RLS decide), contar a chamada no
 * limite de taxa e devolver erro legivel. O corpo so traduz a entrada e chama o servico.
 */
export function createToolDefiner(server: McpServer, createDb: CreateDb) {
  return function defineTool<S extends z.ZodObject>(
    name: string,
    config: ToolConfig<S>,
    run: (args: z.infer<S>, context: ToolContext) => Promise<unknown>,
  ) {
    const handler = async (args: z.infer<S>, extra: { http?: { authInfo?: AuthInfo } }) => {
      const authInfo = extra.http?.authInfo;
      const userId = authInfo?.extra?.userId;
      if (!authInfo?.token || typeof userId !== "string") {
        return errorResult("Sessão inválida. Reconecte o conector para autorizar de novo.");
      }
      const db = createDb(authInfo.token);
      try {
        const call = await registerMcpCall(db);
        if (!call.allowed) {
          return errorResult(
            call.reason === "limit"
              ? `Limite de 60 chamadas por minuto atingido. Espere ${call.retryAfterSeconds} segundos e repita. Para criar várias tasks, use bulk_create_tasks.`
              : call.reason === "mfa"
                ? "Esta conta usa verificação em duas etapas e o conector foi autorizado sem o código. Peça à pessoa para desconectar e conectar o kanban-meikora de novo no Claude, digitando o código do app autenticador na tela de autorização."
                : "Falha temporária. Tente de novo em instantes.",
          );
        }
        const result = await run(args, { db, userId });
        return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
      } catch (error) {
        if (error instanceof ToolError) return errorResult(error.message);
        console.error(`Falha na tool ${name}:`, error instanceof Error ? error.message : "desconhecida");
        return errorResult("Falha temporária. Tente de novo em instantes. Se era uma escrita, confira antes com get_task.");
      }
    };
    server.registerTool(name, config as never, handler as never);
  };
}
