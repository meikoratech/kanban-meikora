import { z } from "zod";
import { AuthEmail, DigestEmail, type DigestItem, TaskEmail } from "./templates";
import { textosEmail as tx } from "./textos";

const taskSnapshot = z.object({
  identifier: z.string(),
  project_identifier: z.string(),
  sequence_id: z.number().int(),
  project: z.string(),
  title: z.string(),
  state: z.string(),
  priority: z.string(),
  due_date: z.string().nullish(),
  excerpt: z.string().nullish(),
});

const taskPayload = taskSnapshot.extend({
  actor: z.string().nullish(),
  new_state: z.string().nullish(),
  stage: z.enum(["started", "completed", "reopened"]).nullish(),
  days_late: z.number().int().nullish(),
  in_description: z.boolean().nullish(),
});

const digestPayload = z.object({
  date: z.string(),
  overdue: z.array(taskSnapshot),
  due_today: z.array(taskSnapshot),
  due_tomorrow: z.array(taskSnapshot),
  unread: z.number().int(),
});

export const EMAIL_TEMPLATES = [
  "task_assigned",
  "task_commented",
  "task_mentioned",
  "task_state_changed",
  "task_due_soon",
  "task_overdue",
  "daily_digest",
] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

export type RenderedEmail = { subject: string; html: string; text: string };

/** Erro que nao melhora com nova tentativa: o worker desiste da linha. */
export class InvalidEmailError extends Error {}

/** "2026-11-07" para "07/11/2026", sem fuso: a data ja e a de Sao Paulo. */
export function formatDate(iso: string): string {
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
}

function taskUrl(appUrl: string, task: { project_identifier: string; sequence_id: number }) {
  return `${appUrl}/p/${task.project_identifier}/tasks/${task.sequence_id}`;
}

async function toHtml(element: React.ReactElement): Promise<string> {
  // Import dinamico: o react-dom/server so entra no bundle da rota que envia e-mail.
  const { renderToStaticMarkup } = await import("react-dom/server");
  return `<!DOCTYPE html>${renderToStaticMarkup(element)}`;
}

function headingFor(template: Exclude<EmailTemplate, "daily_digest">, task: z.infer<typeof taskPayload>) {
  const ator = task.actor || tx.alguem;
  const estado = task.new_state || task.state;
  switch (template) {
    case "task_assigned":
      return { subject: tx.assunto.task_assigned(ator), heading: tx.titulo.task_assigned(ator) };
    case "task_commented":
      return { subject: tx.assunto.task_commented(ator), heading: tx.titulo.task_commented(ator) };
    case "task_mentioned":
      return { subject: tx.assunto.task_mentioned(ator), heading: tx.titulo.task_mentioned(ator) };
    case "task_state_changed": {
      const etapa = task.stage ?? "started";
      return {
        subject: tx.assunto.task_state_changed[etapa](),
        heading: tx.titulo.task_state_changed[etapa](ator, estado),
      };
    }
    case "task_due_soon":
      return { subject: tx.assunto.task_due_soon(), heading: tx.titulo.task_due_soon() };
    case "task_overdue": {
      const dias = task.days_late ?? 1;
      return { subject: tx.assunto.task_overdue(dias), heading: tx.titulo.task_overdue(dias) };
    }
  }
}

async function renderTask(template: Exclude<EmailTemplate, "daily_digest">, payload: unknown, appUrl: string) {
  const parsed = taskPayload.safeParse(payload);
  if (!parsed.success) throw new InvalidEmailError(`payload inválido para ${template}`);
  const task = parsed.data;
  const { subject, heading } = headingFor(template, task);

  const fields = [
    { label: tx.campos.projeto, value: task.project },
    { label: tx.campos.estado, value: task.new_state || task.state },
    { label: tx.campos.prioridade, value: tx.prioridades[task.priority] ?? task.priority },
    { label: tx.campos.prazo, value: task.due_date ? formatDate(task.due_date) : tx.semPrazo },
  ];
  const isComment = template === "task_commented" || template === "task_mentioned";
  const excerptLabel = isComment && !task.in_description ? tx.trecho.comentario : tx.trecho.descricao;
  const excerpt = task.excerpt?.trim() || null;
  const url = taskUrl(appUrl, task);
  const preferencesUrl = `${appUrl}/settings/notifications`;

  const html = await toHtml(
    <TaskEmail
      heading={heading}
      identifier={task.identifier}
      title={task.title}
      fields={fields}
      excerptLabel={excerpt ? excerptLabel : null}
      excerpt={excerpt}
      taskUrl={url}
      preferencesUrl={preferencesUrl}
    />,
  );
  const text = [
    heading,
    "",
    `${task.identifier} · ${task.title}`,
    ...fields.map((field) => `${field.label}: ${field.value}`),
    ...(excerpt ? ["", `${excerptLabel}: ${excerpt}`] : []),
    "",
    `${tx.abrirTask}: ${url}`,
    "",
    "--",
    tx.rodape,
    `${tx.preferencias}: ${preferencesUrl}`,
  ].join("\n");

  return { subject: `[${task.identifier}] ${subject}: ${task.title}`, html, text };
}

async function renderDigest(payload: unknown, appUrl: string) {
  const parsed = digestPayload.safeParse(payload);
  if (!parsed.success) throw new InvalidEmailError("payload inválido para daily_digest");
  const digest = parsed.data;

  const item = (task: z.infer<typeof taskSnapshot>): DigestItem => ({
    identifier: task.identifier,
    title: task.title,
    detail: task.due_date ? `${task.project} · ${formatDate(task.due_date)}` : task.project,
    url: taskUrl(appUrl, task),
  });
  const sections = [
    { title: tx.resumo.secaoAtrasadas, items: digest.overdue.map(item) },
    { title: tx.resumo.secaoHoje, items: digest.due_today.map(item) },
    { title: tx.resumo.secaoAmanha, items: digest.due_tomorrow.map(item) },
  ].filter((section) => section.items.length > 0);

  const parts = [
    digest.overdue.length > 0 && tx.resumo.atrasadas(digest.overdue.length),
    digest.due_today.length > 0 && tx.resumo.hoje(digest.due_today.length),
    digest.due_tomorrow.length > 0 && tx.resumo.amanha(digest.due_tomorrow.length),
    digest.unread > 0 && tx.resumo.naoLidas(digest.unread),
  ].filter((part): part is string => Boolean(part));
  if (parts.length === 0) throw new InvalidEmailError("resumo vazio");

  const heading = tx.resumo.titulo(formatDate(digest.date));
  const unreadText = digest.unread > 0 ? tx.resumo.secaoNaoLidas(digest.unread) : null;
  const tasksUrl = `${appUrl}/my-tasks`;
  const preferencesUrl = `${appUrl}/settings/notifications`;

  const html = await toHtml(
    <DigestEmail
      heading={heading}
      sections={sections}
      unreadText={unreadText}
      tasksUrl={tasksUrl}
      preferencesUrl={preferencesUrl}
    />,
  );
  const text = [
    heading,
    ...sections.flatMap((section) => [
      "",
      section.title,
      ...section.items.map((entry) => `- ${entry.identifier} · ${entry.title} (${entry.detail}): ${entry.url}`),
    ]),
    ...(unreadText ? ["", unreadText] : []),
    "",
    `${tx.abrirTasks}: ${tasksUrl}`,
    "",
    "--",
    tx.resumo.rodape,
    `${tx.preferencias}: ${preferencesUrl}`,
  ].join("\n");

  return { subject: tx.resumo.assunto(parts), html, text };
}

/** Assunto, HTML e texto de uma linha da fila. */
export async function renderEmail(template: string, payload: unknown, appUrl: string): Promise<RenderedEmail> {
  if (!(EMAIL_TEMPLATES as readonly string[]).includes(template)) {
    throw new InvalidEmailError(`template desconhecido: ${template}`);
  }
  const base = appUrl.replace(/\/$/, "");
  return template === "daily_digest"
    ? renderDigest(payload, base)
    : renderTask(template as Exclude<EmailTemplate, "daily_digest">, payload, base);
}

const authEmailData = z.object({
  email_action_type: z.string(),
  token: z.string().default(""),
  token_hash: z.string().default(""),
});

/** Tipos que mandam so o codigo: o app nao usa link magico nem troca de e-mail, mas o Auth pode pedir. */
const CODE_ACTIONS = new Set(["magiclink", "email", "email_change", "reauthentication", "signup"]);

/**
 * E-mail do Supabase Auth (hook `send_email`). Convite e senha levam o `token_hash`
 * para as telas `/accept-invite` e `/reset-password`, que so gastam o token no envio
 * do formulario. Avisos (`*_notification`) estao desligados no Auth e voltam `null`.
 */
export async function renderAuthEmail(emailData: unknown, appUrl: string): Promise<RenderedEmail | null> {
  const parsed = authEmailData.safeParse(emailData);
  if (!parsed.success) throw new InvalidEmailError("email_data inválido");
  const { email_action_type: action, token, token_hash: tokenHash } = parsed.data;
  const base = appUrl.replace(/\/$/, "");

  if (action === "invite" || action === "recovery") {
    if (!tokenHash) throw new InvalidEmailError(`token_hash ausente em ${action}`);
    const copy = action === "invite" ? tx.auth.convite : tx.auth.senha;
    const path = action === "invite" ? "/accept-invite" : "/reset-password";
    const url = `${base}${path}?token_hash=${encodeURIComponent(tokenHash)}`;
    const html = await toHtml(
      <AuthEmail heading={copy.titulo} text={copy.texto} note={copy.validade} button={{ label: copy.botao, url }} />,
    );
    const text = [copy.titulo, "", copy.texto, "", `${copy.botao}: ${url}`, "", copy.validade, "", "--", tx.auth.rodape].join("\n");
    return { subject: copy.assunto, html, text };
  }

  if (CODE_ACTIONS.has(action)) {
    if (!token) throw new InvalidEmailError(`token ausente em ${action}`);
    const copy = tx.auth.codigo;
    const html = await toHtml(<AuthEmail heading={copy.titulo} text={copy.texto} code={token} note={copy.validade} />);
    const text = [copy.titulo, "", copy.texto, "", token, "", copy.validade, "", "--", tx.auth.rodape].join("\n");
    return { subject: copy.assunto, html, text };
  }

  return null;
}
