import { expect, test } from "@playwright/test";
import { callTool, login, mcpToken, people, unique } from "./support";

test("o Claude cria e move uma task pelo MCP, e a web mostra pelo Claude", async ({ page, baseURL }) => {
  const token = await mcpToken(people.dono.email);
  const title = `Pelo MCP ${unique()}`;

  const projects = await callTool(baseURL!, token, "list_projects");
  expect(projects.isError).toBe(false);
  expect(projects.text).toContain('"identifier":"WEB"');

  const created = await callTool(baseURL!, token, "create_task", {
    project: "WEB",
    title,
    assignees: [people.membro.email],
    priority: "high",
  });
  expect(created.isError, created.text).toBe(false);
  const { identifier } = JSON.parse(created.text) as { identifier: string };
  expect(identifier).toMatch(/^WEB-\d+$/);

  const moved = await callTool(baseURL!, token, "update_task", { identifier, state: "Em andamento" });
  expect(moved.isError, moved.text).toBe(false);

  await login(page, people.dono.email);
  await page.goto(`/p/WEB/tasks/${identifier.split("-")[1]}`);
  await expect(page.getByRole("combobox", { name: /^Prioridade/ })).toHaveValue("high");
  await expect(page.getByRole("combobox", { name: "Estado" }).locator("option:checked")).toHaveText("Em andamento");
  await expect(page.getByText("pelo Claude").first()).toBeVisible();
});

test("quem esta fora do projeto nao enxerga nada pelo MCP", async ({ baseURL }) => {
  const token = await mcpToken(people.fora.email);
  const projects = await callTool(baseURL!, token, "list_projects");
  expect(projects.text).not.toContain('"identifier":"WEB"');
  const search = await callTool(baseURL!, token, "search_tasks", { project: "WEB" });
  expect(search.isError).toBe(true);
  expect(search.text).toContain("não existe ou você não tem acesso");
});

test("sem token, o MCP responde 401 com o endereco dos metadados OAuth", async ({ baseURL }) => {
  const response = await fetch(`${baseURL}/api/mcp`, { method: "POST", body: "{}" });
  expect(response.status).toBe(401);
  expect(response.headers.get("www-authenticate")).toContain("resource_metadata");
});
