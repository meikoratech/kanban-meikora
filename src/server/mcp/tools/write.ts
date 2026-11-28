import { z } from "zod";
import { PRIORITIES } from "@/lib/tasks/filters";
import { parseTaskRef } from "@/lib/tasks/search";
import { mentionedIds, mentionLink } from "@/lib/comments/mentions";
import { addComment } from "@/server/services/comments";
import type { Db } from "@/server/services/db";
import { createProject } from "@/server/services/projects";
import { archiveTask, changeTask, createTasks, MAX_BATCH, type CreatedTasks } from "@/server/services/tasks";
import { explain, ToolError, type createToolDefiner } from "../kit";
import {
  listOptions,
  loadLabels,
  loadProjectPeople,
  loadStates,
  matchAssignable,
  matchNamed,
  matchPerson,
  resolveProject,
  resolveTask,
  resolveWorkspace,
  type Person,
  type ProjectRef,
} from "../resolve";

/**
 * Troca "@e-mail", "@Nome" ou o termo que o Claude passou pelo link de mencao. Quem
 * nao aparece no texto entra no comeco, para a notificacao sair mesmo assim.
 */
export function withMentions(text: string, cited: { who: string; person: Person }[]) {
  let body = text;
  const missing: Person[] = [];
  for (const { who, person } of cited) {
    const terms = [...new Set([person.email, person.name, who].filter(Boolean))].sort((a, b) => b.length - a.length);
    const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}_\\[])@(?:${escaped.join("|")})(?![\\p{L}\\p{N}_])`, "iu");
    if (pattern.test(body)) body = body.replace(pattern, (_all, lead: string) => `${lead}${mentionLink(person)}`);
    else if (!missing.some((other) => other.userId === person.userId)) missing.push(person);
  }
  return missing.length > 0 ? `${missing.map(mentionLink).join(" ")} ${body}` : body;
}

const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

const project = z.string().describe('Identificador do projeto. Ex.: "WEB".');
const identifier = z.string().describe('Identificador da task. Ex.: "WEB-12".');
const title = z.string().trim().min(1).max(300);
const descriptionMd = z.string().max(100_000).describe("Descrição em Markdown.");
const dueDate = z.iso.date().nullable().describe("Prazo em AAAA-MM-DD. null limpa o prazo.");
const people = z.array(z.string()).max(MAX_BATCH).describe('E-mails ou nomes. Use list_members para ver as opções. Ex.: ["ana@empresa.com"].');
const labelNames = z.array(z.string()).max(MAX_BATCH).describe("Nomes das labels. Use list_states_and_labels para ver as opções.");

const newTask = z.object({
  title,
  description_md: descriptionMd.optional(),
  state: z.string().optional().describe('Nome do estado. Ex.: "Em andamento". Sem ele, o estado padrão do projeto.'),
  priority: z.enum(PRIORITIES).optional(),
  assignees: people.optional(),
  due_date: dueDate.optional(),
  labels: labelNames.optional(),
  parent: z.string().optional().describe('Task-mãe, do mesmo projeto, para criar uma sub-task. Ex.: "WEB-3".'),
});
type NewTask = z.infer<typeof newTask>;

const FORBIDDEN_CREATE = (target: ProjectRef) =>
  `Você não pode criar tasks em ${target.identifier}: seu acesso é somente leitura. Peça a um admin do projeto para mudar seu papel.`;

/** Valida o lote todo antes de gravar e aponta todos os problemas de uma vez. */
async function createInProject(db: Db, userId: string, projectInput: string, items: NewTask[]) {
  const workspaceId = await resolveWorkspace(db, userId);
  const target = await resolveProject(db, workspaceId, projectInput);
  const [states, labels, members, parents] = await Promise.all([
    items.some((item) => item.state) ? loadStates(db, target.id) : Promise.resolve([]),
    items.some((item) => item.labels?.length) ? loadLabels(db, target.id) : Promise.resolve([]),
    items.some((item) => item.assignees?.length) ? loadProjectPeople(db, workspaceId, target.id) : Promise.resolve([]),
    loadParents(db, target, items),
  ]);

  const problems: string[] = [];
  const tasks = items.flatMap((item, index) => {
    try {
      return [
        {
          title: item.title,
          descriptionMd: item.description_md,
          priority: item.priority,
          dueDate: item.due_date,
          stateId: item.state ? matchNamed(states, item.state, "estado", target.identifier).id : undefined,
          parentId: item.parent ? matchParent(parents, item.parent, target) : undefined,
          assigneeIds: (item.assignees ?? []).map((who) => matchAssignable(members, who, userId, target.identifier).userId),
          labelIds: (item.labels ?? []).map((name) => matchNamed(labels, name, "label", target.identifier).id),
        },
      ];
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      problems.push(items.length === 1 ? error.message : `Item ${index + 1} ("${item.title}"): ${error.message}`);
      return [];
    }
  });
  if (problems.length > 0) throw new ToolError(`Nada foi criado. ${problems.join(" | ")}`);

  const result = await createTasks(db, { projectId: target.id, tasks });
  if (!result.ok) {
    throw explain(result.error, {
      forbidden: FORBIDDEN_CREATE(target),
      invalid: "Nada foi criado: o banco recusou os dados. Sub-task não pode ter sub-tasks, e a task-mãe precisa ser do mesmo projeto.",
    });
  }
  return reportCreated(result.data, target, items);
}

function reportCreated(data: CreatedTasks, target: ProjectRef, items: NewTask[]) {
  const created = data.tasks.map((task, index) => ({
    identifier: `${target.identifier}-${task.sequenceId}`,
    title: items[index].title,
  }));
  if (!data.incomplete) return { created };
  const what = data.incomplete.step === "assignees" ? "os responsáveis" : "as labels";
  return {
    created,
    warning: `As tasks foram criadas, mas ${what} não foram gravados. Não crie de novo: complete com update_task.`,
  };
}

async function loadParents(db: Db, target: ProjectRef, items: NewTask[]) {
  const sequences = items.flatMap((item) => {
    const ref = item.parent ? parseTaskRef(item.parent) : null;
    return ref && ref.identifier === target.identifier ? [ref.sequence] : [];
  });
  if (sequences.length === 0) return new Map<number, string>();
  const { data, error } = await db
    .from("tasks")
    .select("id, sequence_id")
    .eq("project_id", target.id)
    .in("sequence_id", sequences);
  if (error) throw new Error(error.code);
  return new Map(data.map((row) => [row.sequence_id, row.id]));
}

function matchParent(parents: Map<number, string>, input: string, target: ProjectRef) {
  const ref = parseTaskRef(input);
  if (!ref) throw new ToolError(`task-mãe '${input}' inválida. Use o formato ${target.identifier}-12.`);
  if (ref.identifier !== target.identifier) {
    throw new ToolError(`A task-mãe precisa ser do projeto ${target.identifier}, e '${input}' é de ${ref.identifier}.`);
  }
  const id = parents.get(ref.sequence);
  if (!id) throw new ToolError(`task-mãe ${input} não existe. Use search_tasks com project='${target.identifier}'.`);
  return id;
}

export function registerWriteTools(defineTool: ReturnType<typeof createToolDefiner>) {
  defineTool(
    "create_task",
    {
      title: "Criar task",
      description:
        'Cria uma task. Ex.: project="WEB", title="Corrigir login", assignees=["ana@empresa.com"], due_date="2026-12-01". Para várias, use bulk_create_tasks.',
      inputSchema: newTask.extend({ project }),
      annotations: WRITE,
    },
    async ({ project: target, ...item }, { db, userId }) => {
      const { created, warning } = await createInProject(db, userId, target, [item]);
      return { ...created[0], ...(warning && { warning }) };
    },
  );

  defineTool(
    "bulk_create_tasks",
    {
      title: "Criar tasks em lote",
      description: `Transforma um escopo em tasks de uma vez, em ordem, até ${MAX_BATCH} por chamada. Se algum item tiver problema, nada é criado e o erro aponta todos. Para mais de ${MAX_BATCH}, divida em várias chamadas. Ex.: project="SITE", tasks=[{title:"Home",assignees:["ana@empresa.com"]},{title:"Contato",assignees:["pedro@empresa.com"]}].`,
      inputSchema: z.object({
        project,
        tasks: z
          .array(newTask)
          .min(1, "Envie pelo menos uma task.")
          .max(MAX_BATCH, `Máximo de ${MAX_BATCH} tasks por chamada. Divida o lote em várias chamadas.`),
      }),
      annotations: WRITE,
    },
    async ({ project: target, tasks }, { db, userId }) => createInProject(db, userId, target, tasks),
  );

  defineTool(
    "update_task",
    {
      title: "Alterar task",
      description:
        'Altera só o que for enviado: título, descrição, estado (move a task para o fim da coluna), prioridade, prazo, responsáveis e labels. Ex.: identifier="WEB-12", state="Em revisão". Ex.: identifier="WEB-12", add_assignees=["ana@empresa.com"], remove_assignees=["Pedro"].',
      inputSchema: z.object({
        identifier,
        title: title.optional(),
        description_md: descriptionMd.optional(),
        state: z.string().optional().describe('Nome do estado. Ex.: "Em revisão".'),
        priority: z.enum(PRIORITIES).optional(),
        due_date: dueDate.optional(),
        add_assignees: people.optional(),
        remove_assignees: people.optional(),
        add_labels: labelNames.optional(),
        remove_labels: labelNames.optional(),
      }),
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (args, { db, userId }) => {
      const workspaceId = await resolveWorkspace(db, userId);
      const task = await resolveTask(db, workspaceId, args.identifier);
      const where = task.project.identifier;
      const usesPeople = Boolean(args.add_assignees?.length || args.remove_assignees?.length);
      const usesLabels = Boolean(args.add_labels?.length || args.remove_labels?.length);
      const [states, labels, members] = await Promise.all([
        args.state ? loadStates(db, task.project.id) : Promise.resolve([]),
        usesLabels ? loadLabels(db, task.project.id) : Promise.resolve([]),
        usesPeople ? loadProjectPeople(db, workspaceId, task.project.id) : Promise.resolve([]),
      ]);

      const removeAssigneeIds = (args.remove_assignees ?? []).map((who) => {
        const person = matchPerson(members, who, userId);
        if (task.assigneeIds.includes(person.userId)) return person.userId;
        const current = members.filter((other) => task.assigneeIds.includes(other.userId)).map((other) => other.name);
        throw new ToolError(`${person.name} não é responsável por ${task.ref}. Responsáveis atuais: ${listOptions(current)}`);
      });
      const removeLabelIds = (args.remove_labels ?? []).map((name) => {
        const label = matchNamed(labels, name, "label", where);
        if (task.labelIds.includes(label.id)) return label.id;
        const current = labels.filter((other) => task.labelIds.includes(other.id)).map((other) => other.name);
        throw new ToolError(`A label '${label.name}' não está em ${task.ref}. Labels atuais: ${listOptions(current)}`);
      });

      const input = {
        taskId: task.id,
        title: args.title,
        descriptionMd: args.description_md,
        priority: args.priority,
        dueDate: args.due_date,
        stateId: args.state ? matchNamed(states, args.state, "estado", where).id : undefined,
        addAssigneeIds: (args.add_assignees ?? []).map((who) => matchAssignable(members, who, userId, where).userId),
        removeAssigneeIds: [...new Set(removeAssigneeIds)],
        addLabelIds: (args.add_labels ?? []).map((name) => matchNamed(labels, name, "label", where).id),
        removeLabelIds: [...new Set(removeLabelIds)],
      };

      const result = await changeTask(db, input);
      if (!result.ok) {
        throw explain(result.error, {
          invalid: "Nada para alterar, ou dados recusados. Envie pelo menos um campo válido além de identifier.",
          conflict: `${task.ref} está arquivada e não pode ser alterada. Restaure na web, nas configurações do projeto.`,
          forbidden: `Você não pode alterar tasks em ${where}: seu acesso é somente leitura. Peça a um admin do projeto para mudar seu papel.`,
        });
      }
      return { identifier: task.ref, updated: Object.keys(args).filter((key) => key !== "identifier" && args[key as keyof typeof args] !== undefined) };
    },
  );

  defineTool(
    "add_comment",
    {
      title: "Comentar em task",
      description:
        'Adiciona um comentário em Markdown, em seu nome. Para citar alguém, passe a pessoa em mentions e escreva "@Nome" ou "@e-mail" no texto: ela recebe uma notificação no app. Só dá para citar quem tem acesso ao projeto. Ex.: identifier="WEB-12", body_md="@ana@empresa.com o PR está aberto.", mentions=["ana@empresa.com"]',
      inputSchema: z.object({
        identifier,
        body_md: z.string().trim().min(1, "O comentário não pode ser vazio.").max(100_000).describe("Texto em Markdown."),
        mentions: people.optional().describe('Pessoas citadas, por e-mail ou nome. Ex.: ["ana@empresa.com"].'),
      }),
      annotations: WRITE,
    },
    async ({ identifier: ref, body_md: text, mentions = [] }, { db, userId }) => {
      const workspaceId = await resolveWorkspace(db, userId);
      const task = await resolveTask(db, workspaceId, ref);
      let bodyMd = text;
      if (mentions.length > 0) {
        const members = await loadProjectPeople(db, workspaceId, task.project.id);
        const cited = mentions.map((who) => ({ who, person: matchAssignable(members, who, userId, task.project.identifier) }));
        bodyMd = withMentions(text, cited);
      }
      const result = await addComment(db, { taskId: task.id, bodyMd });
      if (!result.ok) {
        throw explain(result.error, {
          conflict: `${task.ref} está arquivada e não recebe comentários. Restaure na web, nas configurações do projeto.`,
          forbidden: `Você não pode comentar em ${task.project.identifier}: seu acesso é somente leitura. Peça a um admin do projeto para mudar seu papel.`,
        });
      }
      return { identifier: task.ref, commented: true, mentioned: mentionedIds(bodyMd).length };
    },
  );

  defineTool(
    "create_project",
    {
      title: "Criar projeto",
      description:
        'Cria um projeto com os estados padrão, e você entra como admin. Só admin do workspace pode criar. Ex.: name="Site", identifier="SITE" (de 2 a 10 caracteres, letras maiúsculas e números, começando por letra).',
      inputSchema: z.object({
        name: z.string().trim().min(1).max(100),
        identifier: z.string().describe('Identificador curto, único no workspace. Ex.: "SITE".'),
        description: z.string().max(2000).optional(),
      }),
      annotations: WRITE,
    },
    async ({ name, identifier: wanted, description }, { db, userId }) => {
      const workspaceId = await resolveWorkspace(db, userId);
      const result = await createProject(db, { workspaceId, name, identifier: wanted, description });
      if (!result.ok) {
        throw explain(result.error, {
          invalid: `identificador '${wanted}' inválido. Use de 2 a 10 caracteres, letras maiúsculas e números, começando por letra. Ex.: SITE.`,
          conflict: `Já existe um projeto com o identificador '${wanted.trim().toUpperCase()}'. Escolha outro, ou use list_projects para ver os existentes.`,
          forbidden: "Só admin do workspace pode criar projetos. Peça a um admin, ou escolha um projeto existente com list_projects.",
        });
      }
      const states = result.data.id ? (await loadStates(db, result.data.id)).map((state) => state.name) : [];
      return { identifier: result.data.identifier, name, states };
    },
  );

  defineTool(
    "archive_task",
    {
      title: "Arquivar task",
      description:
        'Arquiva uma task e as sub-tasks abertas dela. Não apaga: dá para restaurar na web, nas configurações do projeto. Ex.: identifier="WEB-12". Não existe exclusão definitiva por aqui.',
      inputSchema: z.object({ identifier }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ identifier: ref }, { db, userId }) => {
      const workspaceId = await resolveWorkspace(db, userId);
      const task = await resolveTask(db, workspaceId, ref);
      if (task.archived) return { identifier: task.ref, archived: true, note: "A task já estava arquivada." };
      const result = await archiveTask(db, { taskId: task.id });
      if (!result.ok) {
        throw explain(result.error, {
          forbidden: `Você não pode arquivar tasks em ${task.project.identifier}: seu acesso é somente leitura. Peça a um admin do projeto para mudar seu papel.`,
        });
      }
      return { identifier: task.ref, archived: true };
    },
  );
}
