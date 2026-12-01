# Third-party licenses

Kanban Meikora is licensed under the PolyForm Shield License 1.0.0. Its dependencies keep their own licenses. This report lists them as of the lockfile in this commit, read from `package-lock.json` and each package's `package.json` and `LICENSE`.

**Summary:** every dependency that ships with the app (runtime) uses a permissive license (MIT, ISC, Apache-2.0, BSD, 0BSD, BlueOak-1.0.0) or a data license (CC-BY-4.0, for `caniuse-lite`). None of them restricts the license of the app that uses them. No runtime dependency is copyleft. Copyleft licenses (MPL-2.0, LGPL-3.0-or-later) appear only in build and test tools that are not part of the deployed app.

To regenerate, run `npm ci` and check each package's `license` field in `package-lock.json`, or use a tool such as `npx license-checker --production --summary`.

## Packages to note

| Package | License | Note |
| --- | --- | --- |
| `cn` 0.5.2 (and 0.2.6, pulled by `shadcn`) | MIT | The npm name `cn` is now published from [shadcn-ui/cn](https://github.com/shadcn-ui/cn) (`LICENSE`: Copyright (c) 2026 shadcn). Both installed versions point to that repository. `cn` is a short, generic name: on upgrades, confirm the package still points to that repository before accepting the new lockfile. |
| `millionsend` 0.11.0 | MIT | Official SDK from [MillionSend/millionsend-node](https://github.com/MillionSend/millionsend-node) (`LICENSE`: Copyright (c) 2026 MillionSend). The SDK is MIT; the MillionSend service has its own terms, which this license does not cover. |
| `caniuse-lite` | CC-BY-4.0 | Browser support data used by the build (via `next`). Attribution is kept in the package. |
| `type-fest` | MIT OR CC0-1.0 | Types only. |
| `sharp` / `@img/sharp-libvips-*` | Apache-2.0 / LGPL-3.0-or-later | Optional image library of `next` and `wrangler`. Prebuilt `libvips` binaries are LGPL and linked dynamically. The Cloudflare build does not use native image optimization. |
| `lightningcss`, `axe-core` | MPL-2.0 | Build (Tailwind) and test (Playwright) tools only, used unmodified. |

## Totals by license

Runtime (387 packages, including transitive ones):

| License | Packages |
| --- | --- |
| MIT | 335 |
| ISC | 19 |
| Apache-2.0 | 13 |
| BSD-3-Clause | 6 |
| 0BSD | 6 |
| BSD-2-Clause | 4 |
| BlueOak-1.0.0 | 2 |
| CC-BY-4.0 | 1 |
| (MIT OR CC0-1.0) | 1 |

Development and build only (730 packages):

| License | Packages |
| --- | --- |
| MIT | 514 |
| Apache-2.0 | 126 |
| ISC | 24 |
| MPL-2.0 | 13 |
| BSD-2-Clause | 11 |
| LGPL-3.0-or-later | 10 |
| BSD-3-Clause | 9 |
| BlueOak-1.0.0 | 9 |
| MIT OR Apache-2.0 | 3 |
| Apache-2.0 AND LGPL-3.0-or-later | 3 |
| CC0-1.0 | 3 |
| MIT-0 | 2 |
| Apache-2.0 AND LGPL-3.0-or-later AND MIT | 1 |
| 0BSD | 1 |
| Python-2.0 | 1 |

## Direct dependencies

| Package | Version | License |
| --- | --- | --- |
| `@base-ui/react` | 1.9.0 | MIT |
| `@dnd-kit/core` | 6.3.1 | MIT |
| `@dnd-kit/sortable` | 10.0.0 | MIT |
| `@dnd-kit/utilities` | 3.2.2 | MIT |
| `@modelcontextprotocol/server` | 2.4.0 | Apache-2.0 |
| `@react-email/body` | 0.3.0 | MIT |
| `@react-email/button` | 0.2.1 | MIT |
| `@react-email/container` | 0.0.16 | MIT |
| `@react-email/head` | 0.0.13 | MIT |
| `@react-email/heading` | 0.0.16 | MIT |
| `@react-email/hr` | 0.0.12 | MIT |
| `@react-email/html` | 0.0.12 | MIT |
| `@react-email/link` | 0.0.13 | MIT |
| `@react-email/preview` | 0.0.14 | MIT |
| `@react-email/section` | 0.0.17 | MIT |
| `@react-email/text` | 0.1.6 | MIT |
| `@supabase/ssr` | 0.12.7 | MIT |
| `@supabase/supabase-js` | 2.119.0 | MIT |
| `@tanstack/react-query` | 5.106.0 | MIT |
| `@tiptap/core` | 3.32.2 | MIT |
| `@tiptap/extension-image` | 3.32.2 | MIT |
| `@tiptap/extension-list` | 3.32.2 | MIT |
| `@tiptap/extension-table` | 3.32.2 | MIT |
| `@tiptap/markdown` | 3.32.2 | MIT |
| `@tiptap/pm` | 3.32.2 | MIT |
| `@tiptap/react` | 3.32.2 | MIT |
| `@tiptap/starter-kit` | 3.32.2 | MIT |
| `class-variance-authority` | 0.7.1 | Apache-2.0 |
| `cmdk` | 1.1.1 | MIT |
| `cn` | 0.5.2 | MIT |
| `jose` | 6.2.15 | MIT |
| `lucide-react` | 1.68.0 | ISC |
| `mcp-handler` | 2.3.0 | Apache-2.0 |
| `millionsend` | 0.11.0 | MIT |
| `next` | 16.4.5 | MIT |
| `react` | 19.3.0 | MIT |
| `react-dom` | 19.3.0 | MIT |
| `shadcn` | 4.23.0 | MIT |
| `tw-animate-css` | 1.4.0 | MIT |
| `zod` | 4.6.7 | MIT |

## Direct development dependencies

| Package | Version | License |
| --- | --- | --- |
| `@opennextjs/cloudflare` | 1.20.16 | MIT |
| `@playwright/test` | 1.65.0 | Apache-2.0 |
| `@tailwindcss/turbopack` | 4.3.4 | MIT |
| `@types/jsdom` | 30.0.0 | MIT |
| `@types/node` | 20.19.43 | MIT |
| `@types/react` | 19.3.0 | MIT |
| `@types/react-dom` | 19.3.0 | MIT |
| `eslint` | 9.39.5 | MIT |
| `eslint-config-next` | 16.4.5 | MIT |
| `jsdom` | 29.1.1 | MIT |
| `tailwindcss` | 4.3.4 | MIT |
| `typescript` | 5.9.3 | Apache-2.0 |
| `vitest` | 4.1.12 | MIT |
| `wrangler` | 4.157.0 | MIT OR Apache-2.0 |
