# Kanban Meikora

**Português** · [English](README.md)

Um gerenciador de tasks para equipes, pequeno e fácil de hospedar por conta própria, com um servidor [MCP](https://modelcontextprotocol.io) embutido para o Claude (ou qualquer cliente MCP) ler e organizar as tasks em seu nome. Feito com Next.js, Supabase e Cloudflare Workers. A interface é em português.

<!-- Screenshot pendente: docs/images/board.png (board de um projeto de exemplo). -->

## O que tem

- Projetos com board, lista e raias por pessoa, arrastando cards entre os estados.
- Detalhe da task com descrição em Markdown, comentários com menção, anexos, sub-tasks, labels, prioridade e prazo.
- Visões salvas e filtros que viajam pela URL.
- Tela da Equipe com a carga de cada pessoa.
- Docs do projeto (páginas com histórico de versões e aviso de conflito).
- Avisos por e-mail (por padrão, atribuição e mudanças de etapa; cada pessoa liga outros).
- Verificação em duas etapas (TOTP) opcional.
- Servidor MCP com OAuth: o Claude age como a pessoa que entrou, vê só o que ela vê e nunca apaga nada (no máximo arquiva).

## Stack

| Peça | Tecnologia |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Tiptap, dnd-kit |
| Banco, Auth, arquivos e Realtime | Supabase (Postgres com Row Level Security e testes pgTAP) |
| Hospedagem | Cloudflare Workers com [OpenNext](https://opennext.js.org/cloudflare) |
| E-mail | [MillionSend](https://github.com/MillionSend/millionsend-node) (API compatível com a Resend); Mailpit no ambiente local |
| MCP | `@modelcontextprotocol/server` + `mcp-handler`, com OAuth do Supabase Auth |
| Testes | Vitest, Playwright e pgTAP |

Quem decide o acesso é o banco: a web e o MCP consultam sempre com o token da própria pessoa, e a RLS diz o que ela pode ver ou mudar. As regras de negócio ficam em `src/server/services`. As regras do projeto estão em [CLAUDE.md](CLAUDE.md).

## Rodar localmente

Tudo roda na sua máquina: banco, login, arquivos e e-mail vêm do Supabase local, no Docker. Não precisa de conta no Supabase, na Cloudflare nem em provedor de e-mail, nem de acesso à instância da Meikora.

Precisa de Node 22 com npm 11 (`npm install -g npm@11`; a versão exata está em `packageManager` no `package.json`), Docker e a [CLI do Supabase](https://supabase.com/docs/guides/local-development/cli/getting-started).

```bash
npm ci
supabase start            # aplica todas as migrations e o supabase/seed.sql
cp .env.example .env.local
```

Preencha o `.env.local` com a saída de `supabase status -o env`. Depois:

```bash
npm run dev
```

Abra http://127.0.0.1:3000 (use `127.0.0.1`, não `localhost`: o cookie de sessão depende do host). O `supabase db reset` cria as contas `dono@kanban.test`, `membro@kanban.test` e `fora@kanban.test`, todas com a senha `senha-local-123`. Os e-mails locais vão para o Mailpit, em http://127.0.0.1:54324.

Comandos do dia a dia:

```bash
npm run typecheck
npm run lint
npm test               # Vitest
supabase test db       # pgTAP
npm run e2e            # Playwright, contra o Supabase local
npm run cf:preview     # roda no runtime da Cloudflare (usa .dev.vars)
```

O `npm run build` lê o endereço e a chave do Supabase do `.env.local`, então mantenha esse arquivo ao rodar o build. Para o `npm run cf:preview`, copie também o `.env.local` para `.dev.vars`: o `wrangler.jsonc` não traz variáveis, então o Worker local só enxerga o que estiver ali.

## Hospedar a sua instância

Dá para rodar a sua própria instância com um projeto do Supabase e uma conta da Cloudflare. O passo a passo está em [docs/self-hosting.md](docs/self-hosting.md) (em inglês).

## Conectar o Claude (MCP)

O endereço do MCP é `https://<seu-app>/api/mcp`. A autenticação é por OAuth: a pessoa entra com a conta do Kanban e aprova a conexão.

- **Claude (web ou desktop):** Settings > Connectors > Add custom connector, cole o endereço, clique em Connect e autorize.
- **Claude Code:** `claude mcp add --transport http kanban https://<seu-app>/api/mcp` e depois `/mcp` dentro do Claude Code para entrar.

Tools disponíveis: `list_projects`, `create_project`, `list_states_and_labels`, `list_members`, `my_tasks`, `search_tasks`, `get_task`, `create_task`, `bulk_create_tasks`, `update_task`, `add_comment`, `archive_task`, `team_workload`, `list_pages`, `get_page`, `create_page`, `update_page`. O limite é de 60 chamadas por minuto, por pessoa.

Para quem usa o app no dia a dia, há um passo a passo em [docs/guia-de-uso.md](docs/guia-de-uso.md). Para manter uma instância no ar: [docs/operacao.md](docs/operacao.md).

## Contribuir

Contribuições são bem-vindas. Leia antes o [CONTRIBUTING.md](CONTRIBUTING.md): todo commit precisa da assinatura do [Developer Certificate of Origin](https://developercertificate.org) (`git commit -s`). Siga o [Código de Conduta](CODE_OF_CONDUCT.md). Para relatar uma vulnerabilidade, veja o [SECURITY.md](SECURITY.md).

## Licença

O Kanban Meikora tem o código aberto para leitura e é de uso gratuito, sob a [PolyForm Shield License 1.0.0](LICENSE) (`PolyForm-Shield-1.0.0`). Qualquer pessoa ou empresa pode usar sem pagar, subir a própria instância, mudar o código e compartilhá-lo. O que a licença proíbe é oferecer um produto que concorra com o Kanban Meikora: vender, revender ou oferecer o app como serviço hospedado para outras pessoas, pago ou gratuito.

Quem repassar uma cópia precisa manter as linhas `Required Notice:` do começo do [LICENSE](LICENSE), que creditam a Meikora como autora.

As versões publicadas antes desta mudança estavam sob a AGPL-3.0-only.

A licença cobre o código, não os nomes e logos "Meikora" e "Kanban Meikora". Veja [TRADEMARKS.md](TRADEMARKS.md).

As dependências mantêm as próprias licenças: veja [docs/third-party-licenses.md](docs/third-party-licenses.md).
