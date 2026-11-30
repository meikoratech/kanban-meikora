# Contributing to Kanban Meikora

Thanks for your interest. This guide explains how changes get in, the rules for database migrations, and the sign-off every commit needs. We use the [Developer Certificate of Origin](#developer-certificate-of-origin-dco) (`git commit -s`), not a Contributor License Agreement: there is nothing to sign besides your commits.

The app's interface, code comments and most internal docs are in Brazilian Portuguese. Issues and pull requests can be written in English or Portuguese.

## Before you start

- For a bug, open an issue with the bug template: steps to reproduce, what you expected and what happened.
- For a feature or a larger change, open an issue first and wait for a maintainer to agree on the approach. Small fixes (typos, obvious bugs) can go straight to a pull request.
- Never report a security problem in a public issue: see [SECURITY.md](SECURITY.md).
- Read [CLAUDE.md](CLAUDE.md). It holds the project rules that reviews check, for example: access is decided by RLS, business rules only in `src/server/services`, interface text only in `src/lib/strings-pt.ts`, and no code copied from other projects whose license is incompatible.

## Workflow

1. Fork the repository and create a branch from `main`.
2. Set up the local environment as described in the [README](README.md#run-locally). Everything runs against the local Supabase stack in Docker, with emails caught by Mailpit: you need no cloud account and no access to the Meikora instance, and you should never point a local build at it.
3. Make your change with tests: Vitest for code in `src/`, pgTAP in `supabase/tests` for anything in the database, Playwright in `e2e/` for user flows when it makes sense.
4. Run the checks locally:

   ```bash
   npm run typecheck
   npm run lint
   npm test
   supabase test db
   npm run build
   ```

   If you touched a route, also run `npm run cf:preview`: the app runs on Cloudflare Workers, which differs from `next dev`.
5. Commit with sign-off (`git commit -s`, see below) and open a pull request using the template.
6. CI repeats the checks, runs the E2E tests and verifies the sign-off. A maintainer reviews the change. Keep pull requests small and focused on one thing.

Maintainers merge. Deployment of the Meikora instance happens from `main` and is not part of a contribution.

## Database migrations

Migrations live in `supabase/migrations` and are numbered (`0013_name.sql`). The rules:

- Never edit a migration that is already on `main`: create the next one.
- After a schema change, regenerate the types: `supabase gen types typescript --local > src/types/database.ts`.
- Every new table needs RLS, the restrictive `mfa_required` policy (see migration 0010), explicit `grant`s (no privilege for `anon` and `authenticated` by default; in `update`, only editable columns) and a pgTAP test in `supabase/tests`.
- Every new function needs `revoke all on function ... from public, anon, authenticated`. The `public` schema has no functions: use triggers for database logic.
- Run `supabase db reset` and `supabase test db` before opening the pull request.
- Say in the pull request description that it contains a migration. Maintainers apply it to production themselves before merging; contributors never need production access.

## Developer Certificate of Origin (DCO)

We do not use a CLA. Instead, every commit must be signed off under the [Developer Certificate of Origin 1.1](https://developercertificate.org), which states that you wrote the change or otherwise have the right to submit it under the project's license.

Sign off by adding `-s` to your commits:

```bash
git commit -s -m "Fix drag and drop on collapsed columns"
```

This adds a line with the name and email from your git config:

```
Signed-off-by: Your Name <you@example.com>
```

The sign-off email must match the commit author's email. If you forgot it:

```bash
git commit --amend -s --no-edit          # last commit
git rebase --signoff main                # every commit in the branch
git push --force-with-lease
```

The DCO check in CI fails while any commit in the pull request lacks a matching sign-off. The only exception is Dependabot's own commits in its own pull requests, since it cannot sign off.

## License of contributions

By contributing, you agree that your contribution is licensed under the project's license, the [GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`). You keep the copyright of your contribution.

## Code of Conduct

Everyone taking part in this project follows the [Code of Conduct](CODE_OF_CONDUCT.md).
