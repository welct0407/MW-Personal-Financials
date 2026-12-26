# Change notes — online DEV version prepared, 26 December 2026

## Purpose
Prepare the online DEV version of MW Wallet at `dev-wallet.mw-credit.com`. Everything is written and tested locally; nothing is created online and the owner has not yet approved creation.

## Changes
- Infrastructure (Forge): `infrastructure/` (shared and app Terraform roots, DEV settings, set-up order and undo in `infrastructure/README.md`), `cloudbuild.yaml`, `.gcloudignore`, `.github/workflows/ci.yml` (live-database script test).
- Database (Forge): `database/bootstrap.sql` (database and closed roles), `database/people.sql` (the two people from a private file), `scripts/live-database.sh` and `scripts/live-database.test.sh`, `scripts/db-test.sh` now uses the same bootstrap.
- Delivery (Forge): `scripts/publish-hosting.mjs` (check, publish, roll back the web app), `tests/e2e/serve.ts`, `playwright.config.ts`.
- API (Byte): `services/lib/config.ts` (two ways to set the database, never both), `services/lib/cloud-sql.ts` (Cloud SQL link with the service's own Google identity), `services/lib/database.ts` (503 on any connection failure, one retry only when a link that worked before fails), `services/api/server.ts`, `package.json` and lock file (`@google-cloud/cloud-sql-connector`), `apps/pwa/pwa/offline.html`.
- Tests: `tests/db/cloud-sql.test.ts`, `tests/e2e/hosting.spec.ts`, `tests/unit/hosting.test.ts`, and edits to `tests/unit/api.test.ts`, `build.test.ts`, `config.test.ts`, `tests/e2e/people.ts`, `shell.spec.ts`.
- Documents: `docs/Solution_Design.md` (database settings, status, infrastructure), `README.md`, `database/README.md`.

## Owner decisions (26 December 2026)
- Addresses: `dev-wallet.mw-credit.com` for the test version and `wallet.mw-credit.com` for the real one.
- `codex-cloud-read` gets no access to this app's databases.
- The shared server's daily backups are enough for DEV.
- The two real people's email addresses are allowed in the DEV database; all other data is synthetic.

## Checks
| Command | Result |
| --- | --- |
| `npm run check` | Pass, 48 unit tests (Byte, uncommitted tree) |
| `npm run build:prod` | Pass (Byte) |
| `npm run test:db` | Pass, 73 tests (Byte) |
| Live-database script test on a throwaway server | Pass (Byte) |
| `npm run test:e2e` | Pass, 47 tests on Chromium (Byte) |
| `npm audit` | 0 findings (Byte) |
| Independent review (Chase) | No High defects; 2 Medium (the security policy may be too narrow for Safari sign-in; the undo steps) and Low findings, fixed by Forge except one: the administrator password goes to the loopback tunnel before the server is identified (accepted, local only) |
| Forge's results after the fixes | Live-database script test: 53 checks pass, including the full undo of the database |
| Final checks after all fixes | `check` 48, `build:prod`, `test:db` 73, live-database script test, `test:e2e` 47 on Chromium, `npm audit` 0: all pass |
| GitHub run | Started after this commit; the result is recorded with the next push |

## Not run
- The Docker image build.
- Real Cloud SQL sign-in.
- Google sign-in under the security policy.
- A real iPhone or iPad.
- The certificate for the address.
- The DNS token.
- Any creation or deployment online.

## Recovery
Nothing is created online, so revert the commits of this batch. After a later creation, `infrastructure/README.md` holds the undo steps.

## Open questions
- Owner go-ahead to create the DEV resources, DNS records and database, and the change to the shared sign-in settings in MW-Credit-App (add the DEV address to the authorized domains; see the warning in the design).

## Remaining work
The GitHub run, then the owner's go-ahead and the first set-up in `infrastructure/README.md`.
