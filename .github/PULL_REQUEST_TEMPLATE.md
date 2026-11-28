## What and why / O quê e por quê

<!-- Link the issue: Closes #123 -->

## How to test / Como testar

## Checklist

- [ ] `npm run typecheck`, `npm run lint` and `npm test` pass
- [ ] `supabase test db` passes (if the database changed)
- [ ] Tests added or updated for the change
- [ ] Interface text only in `src/lib/strings-pt.ts`
- [ ] Every commit is signed off (`git commit -s`, see CONTRIBUTING.md)

## Migration

- [ ] This pull request has **no** migration
- [ ] This pull request has a migration: `supabase/migrations/____.sql` (maintainers apply it before merging)
