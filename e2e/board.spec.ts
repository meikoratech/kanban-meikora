import { expect, test } from "@playwright/test";
import { login, newSession, people, unique } from "./support";

test("criar task no board, outra pessoa ve em tempo real, detalhe e comentario", async ({ page, browser }) => {
  const title = `Task E2E ${unique()}`;
  await login(page, people.dono.email);
  await page.goto("/p/WEB/tasks");

  const other = await newSession(browser, people.membro.email);
  await other.page.goto("/p/WEB/tasks");
  await expect(other.page.getByRole("button", { name: /Adicionar task: A fazer/ })).toBeVisible();

  await page.getByRole("button", { name: /Adicionar task: A fazer/ }).click();
  await page.getByLabel("Título da task e Enter").fill(title);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  // Realtime: a outra aba recebe sem recarregar.
  await expect(other.page.getByRole("link", { name: title })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("link", { name: title }).click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("combobox", { name: /^Prioridade/ }).selectOption({ label: "Alta" });
  await panel.getByRole("combobox", { name: "Estado" }).selectOption({ label: "Em andamento" });

  await page.getByPlaceholder("Escreva um comentário. Use @ para citar alguém.").click();
  await page.keyboard.type("Comentário do E2E");
  await page.getByRole("button", { name: "Comentar" }).click();
  await expect(page.getByText("Comentário do E2E")).toBeVisible();

  // Tudo gravado: recarregar a outra aba mostra a task em andamento, com o comentario.
  await other.page.reload();
  await other.page.getByRole("link", { name: title }).click();
  const otherPanel = other.page.getByRole("dialog");
  await expect(otherPanel.getByRole("combobox", { name: "Estado" }).locator("option:checked")).toHaveText("Em andamento");
  await expect(otherPanel.getByRole("combobox", { name: /^Prioridade/ })).toHaveValue("high");
  await expect(other.page.getByText("Comentário do E2E")).toBeVisible();
  await other.context.close();
});

test.describe("coluna recolhida (KM-7)", () => {
  test.use({ viewport: { width: 1920, height: 900 } });

  test("soltar card em Concluida recolhida move sem quebrar a tela, e grava", async ({ page }) => {
    const title = `Task KM-7 ${unique()}`;
    await login(page, people.dono.email);
    await page.goto("/p/WEB/tasks");
    await page.getByRole("button", { name: /Adicionar task: A fazer/ }).click();
    await page.getByLabel("Título da task e Enter").fill(title);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    const card = page.getByRole("link", { name: title });
    await expect(card).toBeVisible();
    // Espera o card sair do estado temporario (so arrasta depois de gravado).
    await page.waitForTimeout(1000);

    const done = page.getByRole("region", { name: "Concluída" });
    await expect(done.getByRole("button", { name: "Expandir Concluída" })).toBeVisible();

    // Com Completo aberta, Concluida pode ficar fora da tela: traz para a vista antes de medir.
    await done.scrollIntoViewIfNeeded();
    const from = (await card.boundingBox())!;
    const to = (await done.boundingBox())!;
    await page.mouse.move(from.x + 20, from.y + 10);
    await page.mouse.down();
    await page.mouse.move(from.x + 30, from.y + 20, { steps: 5 });
    await page.mouse.move(to.x + to.width / 2, to.y + 120, { steps: 25 });
    // Parado sobre a coluna: antes, ela abria e fechava em laco ate o React desistir.
    for (let i = 0; i < 10; i++) await page.mouse.move(to.x + to.width / 2 + (i % 2 ? 3 : -3), to.y + 120);
    await page.mouse.up();

    await expect(page.getByText("Algo deu errado")).toHaveCount(0);
    await expect(card).toBeHidden();

    await page.reload();
    await page.getByRole("button", { name: "Expandir Concluída" }).click();
    await expect(page.getByRole("region", { name: "Concluída" }).getByRole("link", { name: title })).toBeVisible();
  });
});

test("quem esta fora do projeto nao abre o board", async ({ page }) => {
  await login(page, people.fora.email);
  await page.goto("/p/WEB/tasks");
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
});
