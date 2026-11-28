/**
 * Texto dos e-mails. Fica no servidor, como as mensagens do MCP: `strings-pt.ts`
 * vai para o navegador, e estes textos nunca vao.
 */
export const textosEmail = {
  marca: "Kanban Meikora",
  alguem: "Alguém",
  abrirTask: "Abrir task",
  abrirTasks: "Abrir minhas tasks",
  rodape: "Você recebe este e-mail porque participa deste projeto no Kanban Meikora.",
  preferencias: "Mudar o que chega por e-mail",
  campos: { projeto: "Projeto", estado: "Estado", prioridade: "Prioridade", prazo: "Prazo" },
  semPrazo: "Sem prazo",
  prioridades: { none: "Sem prioridade", low: "Baixa", medium: "Média", high: "Alta", urgent: "Urgente" } as Record<
    string,
    string
  >,
  assunto: {
    task_assigned: (ator: string) => `Nova task de ${ator}`,
    task_commented: (ator: string) => `${ator} comentou`,
    task_mentioned: (ator: string) => `${ator} mencionou você`,
    task_state_changed: {
      started: () => "Task em andamento",
      completed: () => "Task concluída",
      reopened: () => "Task voltou para pendente",
    },
    task_due_soon: () => "Prazo amanhã",
    task_overdue: (dias: number) => (dias === 1 ? "Atrasada há 1 dia" : `Atrasada há ${dias} dias`),
  },
  titulo: {
    task_assigned: (ator: string) => `${ator} atribuiu esta task a você`,
    task_commented: (ator: string) => `${ator} comentou nesta task`,
    task_mentioned: (ator: string) => `${ator} mencionou você nesta task`,
    task_state_changed: {
      started: (ator: string, estado: string) => `${ator} moveu esta task para ${estado}`,
      completed: (ator: string, estado: string) => `${ator} concluiu esta task (${estado})`,
      reopened: (ator: string, estado: string) => `${ator} voltou esta task para ${estado}`,
    },
    task_due_soon: () => "O prazo desta task é amanhã",
    task_overdue: (dias: number) =>
      dias === 1 ? "Esta task está atrasada há 1 dia" : `Esta task está atrasada há ${dias} dias`,
  },
  trecho: {
    comentario: "Comentário",
    descricao: "Descrição",
  },
  resumo: {
    assunto: (partes: string[]) => `Resumo do dia: ${partes.join(", ")}`,
    titulo: (data: string) => `Seu resumo de ${data}`,
    atrasadas: (n: number) => (n === 1 ? "1 atrasada" : `${n} atrasadas`),
    hoje: (n: number) => (n === 1 ? "1 vence hoje" : `${n} vencem hoje`),
    amanha: (n: number) => (n === 1 ? "1 vence amanhã" : `${n} vencem amanhã`),
    naoLidas: (n: number) => (n === 1 ? "1 notificação não lida" : `${n} notificações não lidas`),
    secaoAtrasadas: "Atrasadas",
    secaoHoje: "Vencem hoje",
    secaoAmanha: "Vencem amanhã",
    secaoNaoLidas: (n: number) =>
      n === 1 ? "Você tem 1 notificação não lida das últimas 24 horas." : `Você tem ${n} notificações não lidas das últimas 24 horas.`,
    rodape: "Você recebe este resumo porque o ligou nas preferências. Ele substitui os avisos de prazo.",
  },
  // E-mails do Supabase Auth, enviados pelo hook `send_email` (src/app/api/auth/send-email).
  auth: {
    rodape: "E-mail automático do Kanban Meikora. Se você não esperava por ele, pode ignorar.",
    convite: {
      assunto: "Você foi convidado para o Kanban Meikora",
      titulo: "Você foi convidado para o Kanban Meikora",
      texto: "Clique no botão abaixo para criar sua senha e entrar.",
      botao: "Aceitar convite",
      validade: "Este link vale por 24 horas. Se ele expirar, peça um novo convite a quem chamou você.",
    },
    senha: {
      assunto: "Redefinição de senha do Kanban Meikora",
      titulo: "Redefinição de senha",
      texto: "Recebemos um pedido para redefinir a senha da sua conta no Kanban Meikora.",
      botao: "Criar nova senha",
      validade: "Este link vale por 24 horas. Se você não fez esse pedido, pode ignorar este e-mail.",
    },
    codigo: {
      assunto: "Seu código do Kanban Meikora",
      titulo: "Seu código de verificação",
      texto: "Use este código para confirmar a operação no Kanban Meikora:",
      validade: "Se você não pediu este código, pode ignorar este e-mail.",
    },
  },
} as const;
