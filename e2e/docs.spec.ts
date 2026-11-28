import { expect, test } from "@playwright/test";
import { login, newSession, people } from "./support";

test("duas pessoas na mesma pagina: aviso de conflito sem perder o texto", async ({ page, browser }) => {
  await login(page, people.dono.email);
  await page.goto("/p/WEB/docs");
  // A aba Docs abre a Visao geral; a pagina nova muda a URL de novo.
  await expect(page).toHaveURL(/\/p\/WEB\/docs\/[0-9a-f-]{36}$/);
  const overview = page.url();
  await page.getByRole("button", { name: "Nova página" }).first().click();
  await expect(page).not.toHaveURL(overview);
  await expect(page.getByLabel("Título da página")).toHaveValue("Sem título");
  const url = page.url();
  const editor = page.getByLabel("Conteúdo da página");
  await expect(editor).toBeVisible();

  const other = await newSession(browser, people.membro.email);
  await other.page.goto(url);
  const otherEditor = other.page.getByLabel("Conteúdo da página");
  await expect(otherEditor).toBeVisible();

  // Conexao lenta da Dona: os salvamentos dela ficam presos por 8 segundos.
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      await new Promise((resolve) => setTimeout(resolve, 8000));
    }
    await route.continue().catch(() => undefined);
  });
  await editor.click();
  await page.keyboard.type("Texto da Dona que nao pode sumir");

  await otherEditor.click();
  await other.page.keyboard.type("Texto do Membro");
  await expect(other.page.getByText(/Editado por Membro Local/)).toBeVisible({ timeout: 15_000 });

  await expect(page.getByText("Membro Local editou esta página.")).toBeVisible({ timeout: 20_000 });
  await expect(editor).toContainText("Texto da Dona que nao pode sumir");

  await page.unroute("**/*");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Salvar o meu por cima" }).click();
  await expect(page.getByText("Membro Local editou esta página.")).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText(/Editado por Dona Local/)).toBeVisible({ timeout: 15_000 });

  // O texto da Dona venceu e chegou ao Membro; o dele ficou no historico.
  await expect(otherEditor).toContainText("Texto da Dona que nao pode sumir", { timeout: 15_000 });
  await page.getByRole("button", { name: /Histórico/ }).click();
  await expect(page.getByText("Texto do Membro").first()).toBeVisible();
  await other.context.close();
});
