import type { McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it, vi } from "vitest";
import { argsOf, fakeDb } from "@/server/services/fake-db";
import type { Db } from "@/server/services/db";
import { registerTools } from "./index";

const workspaceId = "b0000000-0000-4000-a000-000000000001";
const projectId = "c0000000-0000-4000-a000-000000000001";
const taskId = "e0000000-0000-4000-a000-000000000001";
const stateId = "d0000000-0000-4000-a000-000000000001";
const userId = "a0000000-0000-4000-a000-000000000001";

type Handler = (args: unknown, extra: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;

const auth = { http: { authInfo: { token: "token", clientId: "c", scopes: [], extra: { userId } } } };
const allowed = { data: null };
const workspace = { data: { workspace_id: workspaceId } };
const projects = { data: [{ id: projectId, identifier: "WEB", name: "Site", archived_at: null }] };
const foundTask = {
  data: { id: taskId, archived_at: null, task_assignees: [{ user_id: userId }], task_labels: [] },
};

function setup(replies: Parameters<typeof fakeDb>[0]) {
  const fake = fakeDb(replies);
  const tools = new Map<string, { config: { inputSchema: { safeParse: (v: unknown) => { success: boolean } } }; handler: Handler }>();
  const server = {
    registerTool: (name: string, config: never, handler: Handler) => tools.set(name, { config, handler }),
  } as unknown as McpServer;
  const createDb = vi.fn(() => fake.db as Db);
  registerTools(server, createDb);
  const call = async (name: string, args: unknown = {}) => {
    const result = await tools.get(name)!.handler(args, auth);
    return { isError: Boolean(result.isError), text: result.content[0].text };
  };
  return { ...fake, tools, call, createDb };
}

describe("registro das tools", () => {
  it("expõe as 17 tools, sem ping e sem exclusão", () => {
    const { tools } = setup([]);
    expect([...tools.keys()].sort()).toEqual(
      [
        "add_comment",
        "archive_task",
        "bulk_create_tasks",
        "create_project",
        "create_page",
        "create_task",
        "get_page",
        "get_task",
        "list_pages",
        "list_members",
        "list_projects",
        "list_states_and_labels",
        "my_tasks",
        "search_tasks",
        "team_workload",
        "update_page",
        "update_task",
      ].sort(),
    );
  });

  it("lote passa de 25 e o esquema recusa", () => {
    const { tools } = setup([]);
    const schema = tools.get("bulk_create_tasks")!.config.inputSchema;
    const tasks = (n: number) => Array.from({ length: n }, () => ({ title: "x" }));
    expect(schema.safeParse({ project: "WEB", tasks: tasks(25) }).success).toBe(true);
    expect(schema.safeParse({ project: "WEB", tasks: tasks(26) }).success).toBe(false);
  });
});

describe("autenticacao e limite", () => {
  it("usa o token da pessoa", async () => {
    const { call, createDb } = setup([allowed, workspace, { data: [] }, { data: [] }]);
    await call("list_projects");
    expect(createDb).toHaveBeenCalledWith("token");
  });

  it("acima do limite diz quanto esperar e nao consulta nada", async () => {
    const { call, from } = setup([{ error: { code: "MR429", hint: "42" } as never }]);
    const result = await call("list_projects");
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Espere 42 segundos");
    expect(from).toHaveBeenCalledTimes(1);
  });

  it("erro inesperado nao vaza a mensagem do banco", async () => {
    const { call } = setup([allowed, { error: { code: "XX000" } }]);
    const result = await call("list_projects");
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Falha temporária");
    expect(result.text).not.toContain("XX000");
  });
});

describe("escrita", () => {
  it("create_task com projeto errado nao grava e lista as opcoes", async () => {
    const { call, calls } = setup([allowed, workspace, projects]);
    const result = await call("create_task", { project: "WEBB", title: "x" });
    expect(result).toEqual({ isError: true, text: "projeto 'WEBB' não existe ou você não tem acesso; opções: WEB" });
    expect(argsOf(calls, "insert")?.[0]).toEqual({});
    expect(calls.filter((c) => c.method === "insert")).toHaveLength(1);
  });

  it("create_task devolve o identificador humano, sem UUID", async () => {
    const { call } = setup([
      allowed,
      workspace,
      projects,
      { data: { id: stateId } },
      { data: null },
      { data: [{ id: taskId, sequence_id: 12 }] },
    ]);
    const result = await call("create_task", { project: "web", title: "Corrigir" });
    expect(JSON.parse(result.text)).toEqual({ identifier: "WEB-12", title: "Corrigir" });
    expect(result.text).not.toContain(taskId);
  });

  it("leitor recebe a recusa explicada", async () => {
    const { call } = setup([
      allowed,
      workspace,
      projects,
      { data: { id: stateId } },
      { data: null },
      { error: { code: "42501" } },
    ]);
    const result = await call("create_task", { project: "WEB", title: "x" });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("somente leitura");
  });

  it("update_task sem campo nenhum explica", async () => {
    const { call } = setup([allowed, workspace, projects, foundTask]);
    const result = await call("update_task", { identifier: "WEB-12" });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Nada para alterar");
  });

  it("archive_task de task ja arquivada nao escreve", async () => {
    const { call, calls } = setup([
      allowed,
      workspace,
      projects,
      { data: { ...foundTask.data, archived_at: "2026-11-01" } },
    ]);
    const result = await call("archive_task", { identifier: "WEB-12" });
    expect(JSON.parse(result.text)).toMatchObject({ archived: true });
    expect(calls.some((c) => c.method === "update")).toBe(false);
  });

  it("create_project repetido sugere outro identificador", async () => {
    const { call } = setup([allowed, workspace, { error: { code: "23505" } }]);
    const result = await call("create_project", { name: "Site", identifier: "web" });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Já existe um projeto com o identificador 'WEB'");
  });

  it("create_project sem ser admin explica", async () => {
    const { call } = setup([allowed, workspace, { error: { code: "42501" } }]);
    const result = await call("create_project", { name: "Site", identifier: "NOVO" });
    expect(result.text).toContain("Só admin do workspace");
  });
});

describe("paginas", () => {
  const pageId = "10000000-0000-4000-a000-000000000001";
  const tree = {
    data: [
      { id: pageId, parent_id: null, title: "Visão geral", sort_order: 1, version: 3, updated_at: "2026-11-06" },
      { id: "10000000-0000-4000-a000-000000000002", parent_id: pageId, title: "Deploy", sort_order: 1, version: 1, updated_at: "2026-11-06" },
    ],
  };
  const pageRow = (overrides: Record<string, unknown> = {}) => ({
    data: {
      id: pageId,
      project_id: projectId,
      parent_id: null,
      title: "Visão geral",
      content_md: "## Ambientes",
      version: 3,
      archived_at: null,
      updated_at: "2026-11-06",
      updated_source: "web",
      updater: { full_name: "Ana", email: "ana@x.test" },
      ...overrides,
    },
  });

  it("list_pages mostra o caminho de cada pagina", async () => {
    const { call } = setup([allowed, workspace, projects, tree]);
    const result = JSON.parse((await call("list_pages", { project: "WEB" })).text);
    expect(result.pages.map((page: { path: string }) => page.path)).toEqual(["Visão geral", "Visão geral / Deploy"]);
  });

  it("get_page acha pelo titulo sem acento e traz a versao", async () => {
    const { call } = setup([allowed, workspace, projects, tree, pageRow()]);
    const result = JSON.parse((await call("get_page", { project: "WEB", page: "visao geral" })).text);
    expect(result).toMatchObject({ page_id: pageId, version: 3, content_md: "## Ambientes", updated_by: "Ana", updated_via: "web" });
  });

  it("get_page com titulo errado lista as opcoes", async () => {
    const { call } = setup([allowed, workspace, projects, tree]);
    const result = await call("get_page", { project: "WEB", page: "Visao" });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("opções: Visão geral, Deploy");
  });

  it("update_page com versao velha nao grava e diz a versao atual", async () => {
    const { call, calls } = setup([allowed, workspace, projects, tree, pageRow({ version: 5, updated_source: "web" })]);
    const result = await call("update_page", { project: "WEB", page: "Visão geral", expected_version: 3, content_md: "x" });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("versão 5, salva por Ana pela web");
    expect(result.text).toContain("expected_version=5");
    expect(calls.some((c) => c.method === "update")).toBe(false);
  });

  it("update_page em append grava com a versao lida", async () => {
    const { call, calls } = setup([allowed, workspace, projects, tree, pageRow(), { data: [{ version: 4 }] }]);
    const result = await call("update_page", {
      project: "WEB",
      page: pageId,
      expected_version: 3,
      content_md: "- Produção: https://x.test",
      mode: "append",
    });
    expect(JSON.parse(result.text)).toEqual({ project: "WEB", page_id: pageId, version: 4 });
    expect(argsOf(calls, "update")?.[0]).toEqual({ content_md: "## Ambientes\n\n- Produção: https://x.test" });
  });

  it("update_page sem campo explica e expected_version e obrigatorio", async () => {
    const { call, tools } = setup([allowed]);
    const result = await call("update_page", { project: "WEB", page: "x", expected_version: 1 });
    expect(result.text).toContain("Nada para mudar");
    expect(tools.get("update_page")!.config.inputSchema.safeParse({ project: "WEB", page: "x", content_md: "y" }).success).toBe(false);
  });

  it("create_page dentro de outra pagina", async () => {
    const { call, calls } = setup([allowed, workspace, projects, tree, { data: [] }, { data: null }]);
    const result = JSON.parse((await call("create_page", { project: "WEB", title: "Rotina", parent: "Visão geral" })).text);
    expect(result).toMatchObject({ project: "WEB", title: "Rotina", version: 1 });
    const inserts = calls.filter((c) => c.method === "insert" && c.table === "pages");
    expect(inserts[0].args[0]).toMatchObject({ parent_id: pageId, title: "Rotina" });
  });
});
