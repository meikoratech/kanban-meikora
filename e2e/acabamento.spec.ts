import { expect, test } from "@playwright/test";
import { login, people } from "./support";

test("atalhos: ? mostra a ajuda, g p vai para os projetos e / abre a busca", async ({ page }) => {
  await login(page, people.dono.email);
  await page.goto("/my-tasks");
  await expect(page.getByRole("heading", { name: "Minhas tasks" })).toBeVisible();

  await page.keyboard.press("Shift+Slash");
  await expect(page.getByRole("heading", { name: "Atalhos de teclado" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Atalhos de teclado" })).toBeHidden();

  await page.keyboard.press("g");
  await page.keyboard.press("p");
  await expect(page).toHaveURL(/\/projects$/);

  await page.keyboard.press("/");
  await expect(page.getByPlaceholder("Buscar tasks, páginas e projetos…")).toBeVisible();
});

test("endereco que nao existe mostra a 404 com o caminho de volta", async ({ page }) => {
  await login(page, people.dono.email);
  const response = await page.goto("/p/NAOEXISTE/tasks");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  await page.getByRole("link", { name: "Ir para minhas tasks" }).click();
  await expect(page).toHaveURL(/\/my-tasks$/);
});
