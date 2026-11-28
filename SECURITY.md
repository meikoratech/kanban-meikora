# Security policy

## Reporting a vulnerability

Please do not open a public issue, discussion or pull request for a security problem.

Report it privately through GitHub: on this repository, open the **Security** tab and click **Report a vulnerability**. Include what is affected, how to reproduce it and what an attacker could do with it. If you have a proof of concept, attach it to the report.

What to expect:

- We acknowledge the report within 5 business days.
- We keep you posted while we investigate and fix it, and agree with you on when to publish.
- We credit you in the advisory, unless you prefer otherwise.

## Scope

In scope: the code in this repository (web app, MCP server, database migrations and policies).

Out of scope: instances run by other people, third-party services (Supabase, Cloudflare, MillionSend) and their own vulnerabilities, denial of service by volume, social engineering, and reports from automated scanners without a demonstrated impact.

Please test only against your own local or self-hosted instance. Do not access, change or delete data that is not yours.

## Supported versions

Only the latest commit on `main` gets security fixes.
