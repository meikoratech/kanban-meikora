import { describe, expect, it } from "vitest";
import { formatDate, InvalidEmailError, renderEmail } from "./render";

const app = "https://app.test";
const task = {
  identifier: "WEB-12",
  project_identifier: "WEB",
  sequence_id: 12,
  project: "Site",
  title: "Revisar a home",
  state: "Em andamento",
  priority: "high",
  due_date: "2026-11-09",
  excerpt: "Ver o <b>layout</b> com @Ana",
  actor: "Dona",
};

describe("renderEmail", () => {
  it("task nova: assunto com identificador, botao para a task e versao texto", async () => {
    const email = await renderEmail("task_assigned", task, app);
    expect(email.subject).toBe("[WEB-12] Nova task de Dona: Revisar a home");
    expect(email.html).toMatch(/^<!DOCTYPE html><html dir="ltr" lang="pt-BR"/);
    expect(email.html).toContain('href="https://app.test/p/WEB/tasks/12"');
    expect(email.html).toContain('href="https://app.test/settings/notifications"');
    expect(email.text).toContain("Prioridade: Alta");
    expect(email.text).toContain("Prazo: 09/11/2026");
    expect(email.text).toContain("Abrir task: https://app.test/p/WEB/tasks/12");
  });

  it("escapa o conteudo da task no HTML", async () => {
    const email = await renderEmail("task_assigned", { ...task, title: "<script>x</script>" }, app);
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;b&gt;layout&lt;/b&gt;");
  });

  it("etapas: em andamento, concluida e volta para pendente", async () => {
    const started = await renderEmail("task_state_changed", { ...task, stage: "started", new_state: "Em andamento" }, app);
    expect(started.subject).toBe("[WEB-12] Task em andamento: Revisar a home");
    const completed = await renderEmail("task_state_changed", { ...task, stage: "completed", new_state: "Concluída" }, app);
    expect(completed.subject).toBe("[WEB-12] Task concluída: Revisar a home");
    expect(completed.text).toContain("Dona concluiu esta task (Concluída)");
    const reopened = await renderEmail("task_state_changed", { ...task, stage: "reopened", new_state: "A fazer" }, app);
    expect(reopened.subject).toBe("[WEB-12] Task voltou para pendente: Revisar a home");
    expect(reopened.text).toContain("Estado: A fazer");
  });

  it("comentario mostra o trecho como comentario, e sem ator vira Alguem", async () => {
    const email = await renderEmail("task_commented", { ...task, actor: null }, app);
    expect(email.subject).toBe("[WEB-12] Alguém comentou: Revisar a home");
    expect(email.text).toContain("Comentário: Ver o <b>layout</b> com @Ana");
  });

  it("atraso no singular e no plural", async () => {
    expect((await renderEmail("task_overdue", { ...task, days_late: 1 }, app)).subject).toContain("Atrasada há 1 dia:");
    expect((await renderEmail("task_overdue", { ...task, days_late: 4 }, app)).subject).toContain("Atrasada há 4 dias:");
  });

  it("resumo diario conta e lista as tasks", async () => {
    const email = await renderEmail(
      "daily_digest",
      { date: "2026-11-10", overdue: [task], due_today: [], due_tomorrow: [{ ...task, identifier: "WEB-13", sequence_id: 13 }], unread: 2 },
      app,
    );
    expect(email.subject).toBe("Resumo do dia: 1 atrasada, 1 vence amanhã, 2 notificações não lidas");
    expect(email.text).toContain("- WEB-13 · Revisar a home (Site · 09/11/2026): https://app.test/p/WEB/tasks/13");
    expect(email.html).not.toContain("Vencem hoje");
  });

  it("payload invalido ou template desconhecido nao sao tentados de novo", async () => {
    await expect(renderEmail("task_assigned", { title: "x" }, app)).rejects.toBeInstanceOf(InvalidEmailError);
    await expect(renderEmail("spam", task, app)).rejects.toBeInstanceOf(InvalidEmailError);
    await expect(
      renderEmail("daily_digest", { date: "2026-11-10", overdue: [], due_today: [], due_tomorrow: [], unread: 0 }, app),
    ).rejects.toBeInstanceOf(InvalidEmailError);
  });

  it("formata a data sem fuso", () => {
    expect(formatDate("2026-01-02")).toBe("02/01/2026");
  });
});
