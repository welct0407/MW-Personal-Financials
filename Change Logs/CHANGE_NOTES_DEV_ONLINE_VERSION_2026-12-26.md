# Change notes — online DEV version, 26 December 2026

## Purpose
Prepare the online DEV version of MW Wallet at `dev-wallet.mw-credit.com`. Prepared and tested locally first, then created with the owner's approval of the listed items the same day.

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
| GitHub run 51992048845 on `2540350` | Pass: 48 unit, 73 database, live-database script test, 173 browser tests passed and 15 skipped (5 Chromium-only tests in 3 WebKit setups) |
| Second review of the database script (Chase) | No defects |
| GitHub run 52001968440 on `de99b18` | Pass: check, database, browser tests |

## Created online (26 December 2026)
| Step | Result |
| --- | --- |
| `infrastructure/shared` | 8 added, 0 changed, 0 destroyed; state moved to its bucket, new plan shows no changes |
| `infrastructure/app` without the API | 8 added |
| Image from `2540350` | Build `5b1a63fd-1a3d-4cd3-8042-8efd309001d9`, digest `sha256:9a82e37f…0dbf8` (pinned in `dev.tfvars`) |
| Database `personal_financials_dev` | Bootstrap, then V1 and V2 applied and validated from `2540350` |
| API `mw-pf-api-dev` | 1 added. `/health` 200 with the commit; no sign-in 401; another origin 403 |
| DNS, in MW-Credit-App | 2 added: CNAME and certificate TXT |
| Shared sign-in list, in MW-Credit-App | Exactly two addresses added, none removed; every other sign-in setting identical before and after |
| Website | Hosting version `3cf17f2f4367da08`, build `f4c6d6e0c163d5451d0aabbf`; headers as designed; the button opens Google's sign-in window in Chromium |
| The two people | Entered from a private file, deleted afterwards; one is the super user |
| Certificate | Valid; `https://dev-wallet.mw-credit.com` answers 200 since 20:16 UTC |

Loan app: databases, roles, memberships and settings on the shared server were compared before and after the database step and are identical; both its sites answer 200.

**What differed from the plan**
- The first bootstrap run stopped at its own check, with the new database shut. Cloud SQL records grants under `cloudsqladmin`, so taking back the administrator's own grant matched nothing. `bootstrap.sql` now switches that right off, as MW-Credit-App does; `live-database.test.sh` reproduces the case and fails with the old script.
- The first image build was refused because `$PROJECT_ID` in `_IMAGE` was not filled in. The name was passed in full; `cloudbuild.yaml` now has it written out.

## Not done yet
- The Home Screen icon and the look on a real iPhone or iPad, as far as is known.

Done since: a real sign-in, which also proves the API's own database connection. The service's records of 26 December show a sign-in, reads and three saved commands without errors from 20:24 UTC; they do not say on which device.

## Recovery
`infrastructure/README.md` holds the way back for a release and the complete undo of DEV.

## Open questions
None.

## Remaining work
The owner signs in on a real iPhone. Merge the two shared changes in MW-Credit-App, or a later apply there would remove them.
