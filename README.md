# Kanban Meikora

[Português](README.pt-BR.md) · **English**

A small, self-hostable task manager for teams, with a built-in [MCP](https://modelcontextprotocol.io) server so Claude (or any MCP client) can read and organize tasks on your behalf. Built with Next.js, Supabase and Cloudflare Workers. The interface is in Brazilian Portuguese.

<!-- Screenshot pending: docs/images/board.png (board of a sample project). -->

## Features

- Projects with a board, list and per-person lanes; drag and drop between states.
- Task details with Markdown descriptions, comments with mentions, attachments, sub-tasks, labels, priority and due dates.
- Saved views and filters shared by URL.
- Team view with each person's workload.
- Project docs (pages with version history and conflict detection).
- Email notifications (assignment and stage changes by default; each person can turn on more).
- Optional TOTP two-factor authentication.
- MCP server with OAuth: Claude acts as the signed-in person, sees only what that person can see, and never deletes anything (it can only archive).

## Stack

| Part | Technology |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Tiptap, dnd-kit |
| Database, auth, storage, realtime | Supabase (Postgres with Row Level Security, pgTAP tests) |
| Hosting | Cloudflare Workers via [OpenNext](https://opennext.js.org/cloudflare) |
| Email | [MillionSend](https://github.com/MillionSend/millionsend-node) (Resend-compatible API); Mailpit locally |
| MCP | `@modelcontextprotocol/server` + `mcp-handler`, OAuth from Supabase Auth |
| Tests | Vitest, Playwright, pgTAP |

Access control lives in the database: the web app and the MCP server always query with the person's own token, and RLS decides what they can see or change. Business rules live in `src/server/services`. See [CLAUDE.md](CLAUDE.md) for the full list of project rules.

## Run locally

Everything runs on your machine: the database, auth, storage and email all come from the local Supabase stack in Docker. You don't need a Supabase, Cloudflare or email provider account, nor any access to the Meikora instance.

You need Node 22 with npm 11 (`npm install -g npm@11`, the exact version is in `packageManager` in `package.json`), Docker and the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started).

```bash
npm ci
supabase start            # applies every migration and supabase/seed.sql
cp .env.example .env.local
```

Fill `.env.local` with the output of `supabase status -o env`, then:

```bash
npm run dev
```

Open http://127.0.0.1:3000 (use `127.0.0.1`, not `localhost`: the session cookie depends on the host). `supabase db reset` creates the accounts `dono@kanban.test`, `membro@kanban.test` and `fora@kanban.test`, all with the password `senha-local-123`. Local emails go to Mailpit at http://127.0.0.1:54324.

Useful commands:

```bash
npm run typecheck
npm run lint
npm test               # Vitest
supabase test db       # pgTAP
npm run e2e            # Playwright, against the local Supabase
npm run cf:preview     # run in the Cloudflare runtime (uses .dev.vars)
```

`npm run build` reads the Supabase address and key from `.env.local`, so keep it in place when you build. For `npm run cf:preview`, also copy `.env.local` to `.dev.vars`: `wrangler.jsonc` holds no variables, so the local Worker only sees what is there.

## Self-hosting

You can run your own instance on a Supabase project and a Cloudflare account. The step-by-step guide is in [docs/self-hosting.md](docs/self-hosting.md).

## Connect Claude (MCP)

The MCP endpoint is `https://<your-app>/api/mcp`. Authentication is OAuth: the person signs in with their Kanban account and approves the connection.

- **Claude (web or desktop):** Settings > Connectors > Add custom connector, paste the endpoint, then Connect and authorize.
- **Claude Code:** `claude mcp add --transport http kanban https://<your-app>/api/mcp`, then `/mcp` inside Claude Code to sign in.

Available tools: `list_projects`, `create_project`, `list_states_and_labels`, `list_members`, `my_tasks`, `search_tasks`, `get_task`, `create_task`, `bulk_create_tasks`, `update_task`, `add_comment`, `archive_task`, `team_workload`, `list_pages`, `get_page`, `create_page`, `update_page`. Each person is limited to 60 tool calls per minute.

A walkthrough for people using the app (in Portuguese, like the interface) is in [docs/guia-de-uso.md](docs/guia-de-uso.md). Running an instance day to day: [docs/operacao.md](docs/operacao.md).

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: every commit must be signed off under the [Developer Certificate of Origin](https://developercertificate.org) (`git commit -s`). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

## License

Kanban Meikora is source-available and free to use, licensed under the [PolyForm Shield License 1.0.0](LICENSE) (`PolyForm-Shield-1.0.0`). Anyone, companies included, can use it at no cost, run their own instance, change the code and share it. What the license forbids is providing a product that competes with Kanban Meikora: selling it, reselling it or offering it as a hosted service to others, paid or free.

Anyone who passes on a copy must keep the `Required Notice:` lines at the top of the [LICENSE](LICENSE), which credit Meikora as the author.

Versions published before this change were licensed under the AGPL-3.0-only.

The license covers the code, not the "Meikora" and "Kanban Meikora" names and logos. See [TRADEMARKS.md](TRADEMARKS.md).

Third-party dependencies keep their own licenses; see [docs/third-party-licenses.md](docs/third-party-licenses.md).
