# Guia da equipe: Kanban Meikora

Endereço: https://kanban-meikora.meikoratechnology.workers.dev

Treinamento de uns 30 minutos. Siga na ordem, com o app aberto.

## 1. Entrar

1. Você recebe o e-mail **"Você foi convidado para o Kanban Meikora"** (de avisos@meikoratechnology.com). Não achou? Olhe o spam.
2. Clique em **Aceitar convite**, escreva seu nome e crie uma senha de pelo menos 10 caracteres.
3. O link vale 24 horas. Venceu? Peça um novo convite a quem chamou você.

**Esqueceu a senha:** na tela de login, **Esqueci minha senha**. O link chega por e-mail e também vale 24 horas.

**Verificação em duas etapas (opcional, recomendada):** menu **Segurança** > **Ligar a verificação em duas etapas**. Leia o QR code com um app autenticador (Google Authenticator, Microsoft Authenticator, 1Password ou Authy) e digite o código. Daí em diante, o login pede a senha e o código de 6 dígitos. Perdeu o celular? Fale com o dono do workspace, que desliga pelo painel do Supabase.

## 2. O dia a dia

- **Minhas tasks:** o que está com você, agrupado por prazo (atrasadas, hoje, esta semana, depois, sem prazo). Comece o dia por aqui.
- **Projetos > um projeto > Tasks:** o board. Arraste o card entre as colunas para mudar o estado. O **+** de cada coluna (ou a tecla **C**) cria uma task: escreva o título e Enter, e continue digitando para criar várias.
- **Clique no título** de uma task para abrir o detalhe: estado, prioridade, prazo, responsáveis, labels, descrição (em Markdown), sub-tasks, anexos (até 25 MB) e comentários. Tudo salva sozinho.
- **Comentários:** digite **@** para citar alguém; a pessoa recebe a notificação. **Ctrl+Enter** envia.
- **Filtros:** responsável, estado, prioridade, label, prazo e busca por texto. No celular, ficam no botão **Filtros**. O endereço da página guarda o filtro: **Copiar link** manda a mesma visão para um colega. Em **Visões** você salva filtros que usa sempre, só para você ou para o projeto.
- **Equipe:** quantas tasks abertas e atrasadas cada pessoa tem, por projeto. Bate com o board.
- **Docs:** páginas do projeto (a **Visão geral** já vem pronta, com cliente, stack, ambientes e contatos). Salva sozinho. Se outra pessoa salvou a mesma página enquanto você escrevia, aparece o aviso: **Recarregar a versão nova**, **Copiar o meu texto** ou **Salvar o meu por cima**. Nada se perde: o **Histórico** guarda as versões anteriores e permite restaurar. **Não guarde senhas nas páginas.**
- **Busca:** **Ctrl+K** (ou **/**) acha tasks, páginas e projetos.

## 3. Notificações e e-mails

- O **sino** mostra tudo: atribuições, menções, comentários nas suas tasks e mudanças de estado.
- **Por e-mail**, por padrão, só chegam: **task nova** atribuída a você e as **etapas** das tasks em que você é responsável ou que você criou (foi para em andamento, foi concluída, voltou para pendente).
- Quer mais (comentários, menções, lembrete de prazo, resumo diário)? Menu **Preferências de e-mail**.
- Ninguém recebe aviso da própria ação.

## 4. Conectar o Claude

O Claude age como você: vê e altera só o que você pode nos projetos, e a atividade da task mostra **"pelo Claude"**. Ele não apaga nada: no máximo arquiva.

O passo a passo para conectar e exemplos de pedidos estão no [README](../README.md#conectar-o-claude-para-organizar-as-tasks).

**Ligou a verificação em duas etapas depois de conectar?** O Claude passa a responder que precisa reconectar. Em Settings > Connectors, desconecte o kanban-meikora e conecte de novo.

Para ver e revogar os apps conectados: menu **Conexões**. Revogar corta a renovação; o acesso já emitido vale até 1 hora.

## 5. Atalhos

Tecle **?** em qualquer tela para ver todos.

| Tecla | O que faz |
| --- | --- |
| Ctrl+K ou / | Busca |
| g e depois m | Minhas tasks |
| g e depois e | Equipe |
| g e depois p | Projetos |
| C | Nova task (no board ou na lista) |
| Esc | Fecha o detalhe da task |
| Ctrl+Enter | Envia o comentário |

## 6. Deu problema?

- Tela **"Algo deu errado"**: clique em **Tentar de novo**. Se repetir, mande para o dono do workspace o print com o **código do erro** que aparece embaixo.
- **"Página não encontrada"**: a página não existe ou você não tem acesso ao projeto. Peça a um admin para adicionar você.
- **"Muitas tentativas"** no login: espere um minuto.
- E-mail não chegou: confira o spam. O dono e os admins veem tudo o que saiu, e o que voltou, em **Log de e-mails**.

## 7. Para quem administra

- **Convidar:** menu **Membros**, com o papel (membro ou admin) e os projetos.
- **Projeto novo:** menu **Projetos** > **Novo projeto**. Identificador de 2 a 10 letras (vira o prefixo, como `SITE-12`).
- **Estados, labels e membros do projeto:** aba **Configurações** do projeto.
- **Backup:** o banco tem backup todo domingo, feito a partir de um repositório privado de operação. A senha para abrir está no gerenciador de senhas do dono. Como restaurar: `docs/operacao.md`.
