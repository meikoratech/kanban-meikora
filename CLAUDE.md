@AGENTS.md

# Kanban Meikora

Task manager para equipes, com servidor MCP próprio: Next.js + Supabase + Cloudflare Workers. Interface em português.

O app está pronto e em produção. O trabalho agora é de melhorias, UX e UI. Rodar local: `README.md`. Subir uma instância: `docs/self-hosting.md`. Operação, limites conhecidos e ideias: `docs/operacao.md`. Contribuir: `CONTRIBUTING.md`.

## Regras que não podem ser esquecidas

- Nunca copiar código do Plane (AGPL-3.0). Só ideias e fluxos.
- Toda tabela nova nasce com RLS e teste pgTAP em `supabase/tests`.
- A service role só existe em `src/server/supabase/admin.ts`. Nunca no MCP nem em rota de usuário.
- Web e MCP consultam o banco com o token da pessoa. Quem decide o acesso é a RLS.
- Regra de negócio só em `src/server/services`, no formato `(db, input) => resultado`, com Zod na entrada.
- Atividade, numeração e notificações são triggers no banco, para valerem igual em web e MCP.
- `src/server/email/provider.ts` é o único arquivo que conhece o provedor de e-mail.
- Texto de interface só em `src/lib/strings-pt.ts`.
- Markdown é o formato canônico de descrições, comentários e páginas.
- Nunca editar migration já aplicada: crie a seguinte e regenere `src/types/database.ts`.
- Tabela nova nasce sem privilégio para `anon` e `authenticated`: declare os `grant` na migration. Em update, conceda só as colunas editáveis.
- `app_private` fica fora da API. Só as funções usadas em policies têm `grant execute` para `authenticated`. Função nova nasce executável por `public`: toda migration precisa de `revoke all on function ... from public, anon, authenticated` (o `alter default privileges in schema` não resolve). O schema `public` não tem funções: quando precisar de lógica no banco, use trigger.
- Sem exclusão definitiva pelo MCP: só arquivar.
- Toda tabela nova do `public` precisa da policy restritiva `mfa_required` (modelo na 0010). O `mfa.test.sql` falha sem ela.

## Tasks

- O navegador lê tasks, estados, labels e pessoas direto do Supabase (`src/lib/tasks/queries.ts`), para poupar CPU do Worker. Escrita sempre por Server Action, que só chama o serviço.
- Com RLS, `update` e `delete` sem permissão não dão erro: voltam zero linhas. Use `.select("id")` e trate a lista vazia como recusa.
- `insert` em `projects` não pode ter `.select()`: a policy de leitura usa função `stable`, que ainda não enxerga a linha, e o `RETURNING` é recusado.
- Estado e ordem só mudam por `moveTask`. Quem renumera a coluna é o trigger `tasks_rebalance_column`.
- O Realtime publica `tasks`, `notifications` e `pages`. Tabela ligada à task sem `project_id` precisa tocar `tasks.updated_at` para gerar evento.

## Detalhe da task

- Menção é o link Markdown `[@Nome](mention:<uuid>)` (`src/lib/comments/mentions.ts`). O trigger `notify_comment` lê esse formato: não mude um sem o outro.
- Menção na descrição usa o mesmo link e o trigger `notify_description_mention` (0015): avisa só quem entrou na menção, com `payload.in_description`. O e-mail dessa menção tem chave própria em `notification_email`.
- Notificações nascem só por trigger (menção, atribuição, comentário para os responsáveis, mudança de estado para os responsáveis e quem criou a task). Ninguém é avisado da própria ação, e só recebe quem tem acesso ao projeto.
- O canal (`source`) de comentário e atividade vem do banco, pelo claim `client_id`. Comentários anteriores à fase 5 ficam com `source` nulo.
- Anexo fica em `attachments/<task_id>/<uuid>`. A policy do bucket segue o acesso à task da pasta. O servidor só assina o envio, o navegador envia direto ao Storage, e a linha em `task_attachments` só entra se o arquivo já existe na pasta da task.
- O editor (`src/components/tasks/rich-text.tsx`) carrega sob demanda. Comentário também é renderizado por ele: o schema do Tiptap descarta HTML e links fora da lista.

## Filtros

- A URL é a fonte da verdade (`src/lib/tasks/filters.ts`), e `saved_views` grava o mesmo formato. "Eu" vira o id da pessoa, para o link abrir igual para quem recebe.
- O card no board é `raia:task`, a célula é `raia:coluna`: com dois responsáveis, a mesma task aparece em duas raias, e o dnd-kit exige id único.
- A contagem da Equipe (`src/lib/tasks/team.ts`) precisa bater com o board: sub-tasks contam, arquivadas e projetos arquivados não.
- A visão Calendário (`?view=calendar`, `src/components/tasks/task-calendar.tsx`) usa os mesmos filtros. Arrastar um card para outro dia só muda o prazo (`actions.update`).
- A capa do card é a coluna gerada `tasks.cover_path` (primeira imagem `attachment:` da descrição, 0015). O board nunca lê `description_md`; a prévia ao passar o mouse busca descrição e último comentário sob demanda (`getTaskPreview`).

## E-mails

- E-mail nasce de notificação: o trigger `notifications_email` lê a preferência e grava em `email_outbox`. Não insira na fila pelo código.
- Por padrão, só "Nova task" (atribuição) e as etapas: ir para em andamento, concluir e voltar de em andamento para pendente (`app_private.email_stage`). Comentário, menção, lembrete de prazo e resumo diário ficam desligados, e cada pessoa liga em `/settings/notifications`. Decisão da equipe em 06/11/2026.
- O Worker (`/api/internal/send-email`) reserva com update condicional pela service role, sem função no `public`. O trigger `email_outbox_transition` conta as tentativas (5), calcula a espera (2, 4, 8 e 16 minutos) e impede reenviar o que já saiu.
- O banco chama o Worker por `pg_net` com URL e segredo do Vault (`email_worker_url`, `email_webhook_secret`). O cron `email-retry` roda a cada minuto, mas só chama o Worker quando há linha pronta. Linha parada por dois dias vira `skipped`.
- Sem provedor configurado, o Worker responde 503 e não reserva nada.
- Local: `MAILPIT_URL` manda para o Mailpit (http://127.0.0.1:54324). O seed grava no Vault a URL `host.docker.internal:3000` e o segredo de `.env.example`.
- Templates em `src/server/email` (React Email, renderizado com `react-dom/server`, que roda no Worker). Os textos dos e-mails ficam em `src/server/email/textos.ts`, não em `strings-pt.ts`.
- Remetente: `EMAIL_FROM` nas variáveis de runtime do Worker (painel), num domínio verificado no provedor de e-mail (DKIM, SPF e DMARC).
- Convite e senha em produção saem pelo hook `send_email` do Auth (`/api/auth/send-email`, segredo `SEND_EMAIL_HOOK_SECRET`), não por SMTP: o MillionSend Cloud não tem relay. Os textos ficam em `textos.ts`. Local usa os templates de `supabase/templates` e o Mailpit.
- Bounce, reclamação, falha e supressão chegam em `/api/webhooks/millionsend` (Standard Webhooks, `MILLIONSEND_WEBHOOK_SECRET`) e vão para `email_events`, que aparece no log de e-mails. O MillionSend já suprime sozinho o endereço com hard bounce ou reclamação.

## Docs do projeto

- `version` e o histórico de `pages` são do trigger `page_versioning`: a versão sobe só com título ou texto (mover e arquivar não mudam). `page_versions` é só leitura e guarda o estado anterior a cada 10 minutos, quando outra pessoa ou canal salvou antes, em toda escrita do MCP e ao restaurar.
- Salvar é sempre `update ... where version = :lida` (`savePage`). Zero linhas com versão diferente é conflito: o serviço devolve o estado atual, e o editor nunca descarta o texto local.
- O editor (`src/components/docs/page-editor.tsx`) ignora eventos do Realtime enquanto um salvamento está no ar, para não confundir o próprio salvamento com o de outra pessoa.
- Arquivar leva as sub-páginas (trigger `page_archive_cascade`). O banco recusa ciclo na árvore e mãe arquivada. Todo projeto novo nasce com a "Visão geral" (`seed_project_overview`).
- Página não gera notificação nem e-mail. O MCP não arquiva nem apaga página: só cria e atualiza, com `expected_version`.

## E2E

- `e2e/` cobre login (convite, cadastro e recuperação pelo Mailpit), board e detalhe com duas pessoas, conflito em Docs e MCP com token OAuth real. O CI roda contra o Supabase local com o seed, depois do `npm run build`.
- Os testes criam dados com sufixo único e não limpam o banco: na máquina, rode `supabase db reset` se acumular.
- Rótulo com dica entra no nome acessível (`getByLabel(/^Senha/)`), e o select de prioridade leva o ícone (`getByRole("combobox", { name: /^Prioridade/ })`).

## Segurança

- CSP com nonce nas páginas (`src/proxy.ts`), e cabeçalhos fixos (HSTS, frame, nosniff, referrer) em `src/lib/security-headers.ts`, aplicados pelo `next.config.ts`. Script inline precisa do `nonce` lido de `headers().get("x-nonce")`.
- Limite por IP do Workers (`ratelimits` no `wrangler.jsonc`, `src/server/rate-limit.ts`): 120/min nos webhooks e no hook do Auth, 10/min nos formulários de login, senha, convite e código. No `next dev` não limita. O do MCP continua no Postgres.
- MFA TOTP é opcional (`/settings/security`). Com fator verificado, a RLS só entrega dados a sessão `aal2`. Token do OAuth sempre nasce `aal1` e o Auth aprova mesmo com `aal1`: por isso só vale o `client_id` aprovado pela tela de consentimento com `aal2` (`oauth_mfa_clients`). Quem liga o MFA depois de conectar o Claude precisa reconectar.
- Backup: fica fora deste repo, que é público (artifacts de Actions de repo público podem ser baixados por qualquer pessoa). O plano grátis do Supabase não faz backup. Não traga workflow de backup nem os segredos dele para cá.

## Comandos

```bash
npm run dev            # app em http://127.0.0.1:3000 (use 127.0.0.1, não localhost: o cookie de sessão depende do host)
npm run typecheck
npm run lint
npm test               # Vitest
npm run e2e            # Playwright (e2e/), contra o Supabase local; reaproveita o npm run dev
npm run build
npm run cf:build       # pacote para a Cloudflare (OpenNext)
npm run cf:preview     # roda no runtime da Cloudflare, usando .dev.vars
npm run cf:deploy      # não use: o deploy sai do push na main
supabase start         # banco local (Docker)
supabase test db       # pgTAP
supabase db push       # aplica migrations
supabase gen types typescript --local > src/types/database.ts
```

## Particularidades técnicas

- `mcp-handler` 2.x: a rota é `src/app/api/mcp/route.ts` (URL `/api/mcp`, sem `[transport]`), `inputSchema` recebe `z.object(...)`, e o token vem de `ctx.http?.authInfo`.
- Metadados OAuth em `/.well-known/oauth-protected-resource/api/mcp` (e também na raiz).
- Next 16: `middleware` agora é `proxy.ts`.
- Hospedagem na Cloudflare Workers com OpenNext.

## Auth

- Nunca use `[auth.email].enable_signup = false`: isso desliga o login por e-mail. O cadastro público fecha só com `[auth].enable_signup = false`.
- Os links de convite e de senha trazem `token_hash` e abrem um formulário. O token só é gasto no envio, porque filtros de e-mail visitam links.
- `accepted_at` marca o convite como consumido, o que acontece quando o usuário é criado, antes de a pessoa definir a senha.
- Auth de produção: `deploy/producao/supabase/config.toml`, com `supabase config diff` antes do `push`. O `supabase/config.toml` da raiz tem valores locais. A CLI recusa arquivo fora do `--workdir`, por isso os templates têm uma cópia ali: mude os dois (o CI compara).
- Em comando contra um projeto remoto, sempre passe `--project-ref <project-ref>`, sem confiar no projeto vinculado em `supabase/.temp` (fora do git). O ref é o subdomínio de `NEXT_PUBLIC_SUPABASE_URL` da instância.
- O `config push` não aplica `[auth.rate_limit]`. O limite de e-mails do Auth muda só no painel, em Authentication > Rate Limits; com o padrão (2 por hora), o terceiro convite da hora falha com `over_email_send_rate_limit`.

## MCP

- As tools (`src/server/mcp/tools`) só traduzem: `resolve.ts` troca `WEB-12`, e-mail e nome por ids, e a regra fica em `src/server/services`.
- Limite de 60 chamadas por minuto em Postgres: `insert` em `mcp_calls`, e o trigger decide. Só `tools/call` conta.
- Escrita em lote é um insert só. O Worker tem limite de requisições por chamada.
- `source` da atividade vem do claim `client_id`. `task_audit` e `assignee_audit` valem para web e MCP.
- Mensagens das tools ficam em `src/server/mcp`, para o Claude ler. `strings-pt.ts` vai para o navegador.
- Revogar uma conexão não corta o token já emitido: ele vale até expirar (1 hora).
- A rota declara `tools.listChanged: false`: sem isso, o stream `subscriptions/listen` fica aberto no Worker sem nunca avisar nada.
- Teste local: `npm run mcp:token -- dono@kanban.test` gera um token OAuth real. Só roda contra o Supabase local.

## Cloudflare Workers

- `src/proxy.ts` roda com o suporte a Node.js middleware da OpenNext, marcado como experimental. Se quebrar em uma atualização, comece por aí.
- Links do app usam `prefetch={false}`: cada link visível gastava CPU no Worker.
- Não ligar `cacheComponents` nem `partialPrefetching`: com eles, o `/login` travou no runtime.
- Código não pode usar `eval` nem `new Function`. Por isso o `next.config.ts` aponta o shim do SDK do MCP para a versão de Workers.
- Toda mudança em rota deve ser testada com `npm run cf:preview`, além do `npm run dev`.
- Precisa do Workers Paid: o plano grátis dá 10 ms de CPU por requisição, e as telas gastam de 40 a 350 ms (o MCP, cerca de 285 ms em média). O pago dá até 30 s.
- Valores públicos ficam nas Build variables do Workers Builds (build: `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) e nas variáveis de runtime do painel do Worker (Settings > Variables and Secrets), mantidas no deploy pelo `keep_vars: true` do `wrangler.jsonc`, que não guarda valores da instância. Não há `.env.production` no repo. Segredos só com `wrangler secret`, e localmente em `.dev.vars`.
- Publique pelo push na `main`. Não rode `npm run cf:deploy` na sua máquina: o pacote sairia com os valores do `.env.local`, que apontam para o Supabase local.
