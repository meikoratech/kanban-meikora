# Self-hosting

This guide sets up your own instance of Kanban Meikora on a Supabase project and a Cloudflare account. It assumes you already ran the app locally (see the [README](../README.md#run-locally)).

Replace these placeholders throughout:

| Placeholder | Example |
| --- | --- |
| `<project-ref>` | The ref of your Supabase project (Project Settings > General) |
| `<app-url>` | The address of your Worker, e.g. `https://my-kanban.my-account.workers.dev` |
| `<worker-name>` | The Worker name, e.g. `my-kanban` |

## What you need

- A Supabase project. The free plan works, but it pauses after a week without use and has no backups.
- A Cloudflare account on **Workers Paid** (US$ 5/month). The free plan's 10 ms of CPU per request is not enough: pages use 40 to 350 ms.
- An email provider for invitations, password resets and notifications. The code uses [MillionSend](https://github.com/MillionSend/millionsend-node); everything that knows the provider is in `src/server/email/provider.ts`. Without a provider, invitations fail and notification emails stay queued.
- Node 22, the Supabase CLI and a fork or clone of this repository.

## 1. Database

Link the project and apply every migration:

```bash
supabase link --project-ref <project-ref>
supabase db push --project-ref <project-ref>
```

Then check the security advisor:

```bash
supabase db advisors --linked --project-ref <project-ref> --type security
```

## 2. Auth

The production Auth settings live in `deploy/producao/supabase/config.toml` (the root `supabase/config.toml` is for local development). In that file, set:

- `site_url` to `<app-url>`;
- `[auth.hook.send_email] uri` to `<app-url>/api/auth/send-email`.

Keep the rest: public sign-up closed (`[auth] enable_signup = false`; never set `[auth.email] enable_signup = false`, which disables email login), the OAuth server enabled (the MCP needs it) and TOTP MFA enabled.

Generate the secret of the email hook and push the settings:

```bash
export SEND_EMAIL_HOOK_SECRET="v1,whsec_$(openssl rand -base64 32)"
supabase config diff --project-ref <project-ref> --workdir deploy/producao
supabase config push --project-ref <project-ref> --workdir deploy/producao
```

Keep that value for step 4. `config push` does not apply `[auth.rate_limit]`: raise the Auth email limit in the dashboard (Authentication > Rate Limits), otherwise the third invitation of the hour fails.

## 3. Public values

Public values are read in two places, and both must hold the same values:

- the build environment, read by `next build` (the `NEXT_PUBLIC_*` values end up in the browser bundle). With Workers Builds, these are the **Build variables** of the Worker (Settings > Builds). Building from your machine, put them in a `.env.production` that stays out of git (`.env.production.example` is the template);
- the runtime variables of the Worker (Settings > Variables and Secrets, as text), read at runtime. `wrangler.jsonc` sets `keep_vars: true`, so a deploy keeps them.

The build needs `NEXT_PUBLIC_SUPABASE_URL` (`https://<project-ref>.supabase.co`) and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Project Settings > API Keys). The runtime needs both plus `APP_URL` (`<app-url>`). The runtime also needs `EMAIL_FROM`, a sender on a domain verified with your email provider. In `wrangler.jsonc`, set `name` to `<worker-name>`.

Optional: `NEXT_PUBLIC_SOURCE_CODE_URL` in the build environment points the "Source code" link in the sidebar to your fork. Set it if you changed the code and publish your fork. It is fixed at build time: change it and run the build again. Empty or non-http(s) values fall back to the official repository.

Never put secrets in these values.

## 4. Secrets

Store the secrets in the Worker:

```bash
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY      # Project Settings > API Keys (secret key)
npx wrangler secret put MILLIONSEND_API_KEY            # your email provider's API key
npx wrangler secret put MILLIONSEND_WEBHOOK_SECRET     # deliverability webhook (optional)
printf '%s' "$SEND_EMAIL_HOOK_SECRET" | npx wrangler secret put SEND_EMAIL_HOOK_SECRET
```

The database calls the Worker to send notification emails, with a shared secret kept in the Supabase Vault. Generate it, store it in the Worker and in the Vault:

```bash
EMAIL_WEBHOOK_SECRET=$(openssl rand -hex 32)
printf '%s' "$EMAIL_WEBHOOK_SECRET" | npx wrangler secret put EMAIL_WEBHOOK_SECRET
supabase db query --linked --project-ref <project-ref> \
  "select vault.create_secret('<app-url>/api/internal/send-email', 'email_worker_url'); select vault.create_secret('$EMAIL_WEBHOOK_SECRET', 'email_webhook_secret');"
```

## 5. Deploy

The simplest way is [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/): connect your repository to the Worker, with `npx opennextjs-cloudflare build` as the build command and `npx opennextjs-cloudflare deploy` as the deploy command, and set the Build variables from step 3. Every push to `main` then deploys.

To deploy from your machine instead, create the `.env.production` from step 3 and run `npm run cf:deploy` in a checkout **without** `.env.local`: that file takes precedence over `.env.production` and would put local addresses in the bundle.

## 6. First owner

Public sign-up is closed, so the first person is invited by a script that uses the service role. Create a temporary env file outside git with `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `APP_URL` of your instance, then:

```bash
node --env-file=.env.selfhost --experimental-strip-types scripts/seed-owner.ts you@example.com "My team" my-team
rm .env.selfhost
```

The owner gets an invitation email, sets a password and can invite the rest of the team from the app.

## 7. Before you open it to others

- Replace the names and logos: the license covers the code, not the Meikora marks (see [TRADEMARKS.md](../TRADEMARKS.md)).
- The license ([PolyForm Shield 1.0.0](../LICENSE)) lets you run an instance for your own team or company at no cost. It does not let you sell, resell or host Kanban Meikora as a service for others, paid or free. Keep the `Required Notice:` lines of the LICENSE in any copy you pass on.
- Backups: the Supabase free plan has none, so schedule an encrypted `pg_dump` of your database. If you run it from GitHub Actions, use a private repository: Actions artifacts of a public repository can be downloaded by anyone.
