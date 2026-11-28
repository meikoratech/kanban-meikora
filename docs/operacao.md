# Operação

A construção terminou em 09/11/2026 (fases 0 a 8). O histórico detalhado de cada fase fica no git. Este arquivo guarda só o que ainda serve para manter o app no ar.

## Ambiente

Nos comandos abaixo, troque `<project-ref>` pelo ref do projeto de produção: é o subdomínio de `NEXT_PUBLIC_SUPABASE_URL` no `wrangler.jsonc`.

| Peça | Onde |
| --- | --- |
| App | Cloudflare Workers (plano pago, US$ 5 por mês), em `kanban-meikora.meikoratechnology.workers.dev` |
| Banco, Auth e arquivos | Supabase, projeto `<project-ref>`, plano grátis |
| E-mail | MillionSend, domínio `meikoratechnology.com`, até 100 e-mails por dia no plano grátis |
| Backup | Repositório privado de operação, todo domingo |

## Publicar mudanças

O deploy sai do push na `main`. Não rode `npm run cf:deploy`.

Migration nova, antes de mesclar:

```bash
supabase db push --project-ref <project-ref>
```

Mudança em `deploy/producao/supabase/config.toml`, antes de mesclar:

```bash
supabase config diff --project-ref <project-ref> --workdir deploy/producao
```

```bash
supabase config push --project-ref <project-ref> --workdir deploy/producao
```

Depois de uma migration, confira o advisor:

```bash
supabase db advisors --linked --project-ref <project-ref> --type security
```

Devem aparecer só dois avisos: `auth_otp_long_expiry` (proposital, porque o link de convite vale 24 horas) e `auth_leaked_password_protection` (recurso do plano Pro).

## Segredos

Valores públicos ficam em `.env.production` e em `vars` no `wrangler.jsonc`. Segredos ficam só no Worker, no Vault do Supabase e nos Actions secrets do GitHub.

Os scripts de e-mail e de auth não têm valor padrão: passe `KANBAN_SUPABASE_REF` (o subdomínio de `NEXT_PUBLIC_SUPABASE_URL` no `wrangler.jsonc`) e, no de e-mail, `KANBAN_APP_URL` (o endereço https do app), ex.: `KANBAN_SUPABASE_REF=<project-ref> KANBAN_APP_URL=<app-url> bash scripts/configurar-email-producao.sh`. Sem eles, o script para antes de gravar qualquer coisa. Cada script mostra os valores antes de gravar. Modelos dos valores públicos: `wrangler.example.jsonc` e `.env.production.example`.

Para trocar, rode de novo o script correspondente:

| Script | O que configura |
| --- | --- |
| `scripts/configurar-email-producao.sh` | Chave do MillionSend e segredo que o banco usa para chamar o Worker |
| `scripts/configurar-auth-producao.sh` | Hook de e-mail do Auth e segredo do webhook do MillionSend |

Se a chave da service role mudar:

```bash
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
```

## Backup

O `pg_dump` criptografado roda todo domingo a partir de um repositório privado de operação. O workflow, os segredos (`SUPABASE_DB_URL`, `BACKUP_PASSPHRASE`) e as instruções para trocar a URL do banco ficam lá, porque este repo é público e os artifacts de Actions de um repo público podem ser baixados por qualquer pessoa. A senha para abrir fica no gerenciador de senhas do dono. O backup leva só o banco: os arquivos anexados às tasks ficam de fora.

**Restaurar**, em um projeto novo do Supabase, depois de `gpg -d` e `tar -xzf`:

```bash
psql "$DB_URL" --single-transaction -f roles.sql -f schema.sql -c 'SET session_replication_role = replica' -f data.sql
```

Os segredos do Vault não voltam: rode de novo `scripts/configurar-email-producao.sh`.

## Decisões em aberto

- **Supabase Pro (US$ 25 por mês):** o plano grátis pausa o projeto depois de uma semana sem uso e não tem backup próprio nem proteção contra senhas vazadas. Não foi contratado.
- **DMARC:** está em `p=none`, que só monitora. Depois de algumas semanas sem problema, dá para subir para `quarantine`.
- **Domínio próprio:** o app segue no endereço `workers.dev`.

## Limites conhecidos

**Acesso e segurança**

- Perdeu o celular do MFA: o dono desliga o fator da pessoa no painel do Supabase (Authentication > Users). Não há códigos de recuperação.
- O limite de taxa do Workers é por local da Cloudflare, aproximado: serve contra abuso, não como contagem exata.
- O limite de e-mails do Auth (30 por hora) só muda no painel do Supabase, em Authentication > Rate Limits.
- O pg_net deixa `anon` e `authenticated` executarem `net.http_*` e lerem as tabelas `net.http_request_queue` e `net._http_response`, onde o header `x-webhook-secret` do e-mail passa por um instante. Quem concede é o `supabase_admin`, então o `postgres` das migrations não consegue revogar. É risco aceito (KM-12) só enquanto o schema `net` ficar fora dos schemas expostos da API (`[api].schemas` do `config.toml`): nunca o inclua. O app chama o pg_net só por `app_private.call_email_worker`, que é security definer.

**E-mail**

- Convite e senha não passam pela fila: se o MillionSend estiver fora do ar, o convite falha na tela e é só reenviar.
- Outlook não foi testado. Gmail chega na caixa de entrada.
- O e-mail leva uma cópia da task no momento do aviso. Menção na descrição não avisa ninguém, só em comentário.

**Tasks e MCP**

- `search_tasks` lê até 5000 tasks e filtra no Worker. Passando disso, a resposta traz um aviso.
- Apagar a task não apaga os arquivos do Storage. Na prática, tasks são arquivadas.
- Tirar um anexo é em duas etapas (arquivo, depois linha). Se a segunda falhar, a linha fica apontando para um arquivo que não existe mais.

**Docs do projeto**

- Sem edição simultânea em tempo real: quem salvar por último vê o aviso de conflito.
- Mover página é por menu, não por arrastar.
- Busca de páginas por trecho, sem índice de texto. O histórico mostra as 50 versões mais recentes.

## Ideias de melhoria já percebidas

- Códigos de recuperação do MFA.
- Arrastar páginas na árvore de Docs.
- Botão para apagar projeto na tela (hoje só pelo banco).
- Incluir os anexos no backup, quando o volume justificar.
