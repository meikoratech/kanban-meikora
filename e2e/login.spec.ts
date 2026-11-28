import { expect, test } from "@playwright/test";
import { linkFromEmail, login, PASSWORD, people, unique } from "./support";

test("senha errada mostra o erro e nao entra", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(people.dono.email);
  await page.getByLabel("Senha", { exact: true }).fill("senha-errada-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("login, volta para a pagina pedida e logout", async ({ page }) => {
  await page.goto("/team");
  await expect(page).toHaveURL(/\/login\?next=%2Fteam/);
  await login(page, people.dono.email, PASSWORD, "/team");
  await expect(page).toHaveURL(/\/team$/);
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/my-tasks");
  await expect(page).toHaveURL(/\/login/);
});

test("convite por e-mail, cadastro e recuperacao de senha", async ({ page, browser }) => {
  const email = `e2e-${unique()}@kanban.test`;

  await login(page, people.dono.email);
  await page.goto("/settings/members");
  await page.locator('input[type="email"]').fill(email);
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Enviar convite" }).click();
  await expect(page.getByText("Convite enviado.")).toBeVisible();

  const invited = await browser.newContext();
  const guest = await invited.newPage();
  await guest.goto(await linkFromEmail(email, /https?:\/\/[^"\s]+\/accept-invite\?token_hash=[^"\s]+/));
  await guest.getByLabel("Seu nome").fill("Pessoa E2E");
  await guest.getByLabel(/^Senha/).fill(PASSWORD);
  await guest.getByLabel("Repita a senha").fill(PASSWORD);
  await guest.getByRole("button", { name: "Criar conta" }).click();
  await expect(guest).toHaveURL(/\/my-tasks/);
  await expect(guest.getByRole("link", { name: "Site" })).toBeVisible();

  await guest.getByRole("button", { name: "Sair" }).click();
  await expect(guest).toHaveURL(/\/login$/);
  await guest.goto("/forgot-password");
  await expect(guest.getByRole("heading", { name: "Recuperar senha" })).toBeVisible();
  await guest.getByLabel("E-mail").fill(email);
  await guest.getByRole("button", { name: "Enviar link" }).click();
  await expect(guest.getByRole("status")).toContainText("o link chegará em instantes");

  await guest.goto(await linkFromEmail(email, /https?:\/\/[^"\s]+\/reset-password\?token_hash=[^"\s]+/));
  await guest.getByLabel(/^Nova senha/).fill("senha-nova-e2e-456");
  await guest.getByLabel("Repita a senha").fill("senha-nova-e2e-456");
  await guest.getByRole("button", { name: "Salvar senha" }).click();
  await expect(guest).toHaveURL(/\/my-tasks/);

  await guest.getByRole("button", { name: "Sair" }).click();
  await expect(guest).toHaveURL(/\/login$/);
  await login(guest, email, "senha-nova-e2e-456");
  await invited.close();
});
