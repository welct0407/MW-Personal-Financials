# Change notes — batch B1, sign-in, first schema, accounts and categories, 26 December 2026

## Purpose
Build batch B1 as approved: the database, the API, the database test script and the CI job (part 1 done), and the screens (part 2, built). Tested only on a temporary database.

## Changes
- Part 1 (done): `database/migrations/V1__first_schema.sql` with six tables, the API (token check, allowed people, commands, idempotency), `scripts/db-test.sh` and `tests/db/`, and a CI `database` job. Design is in [docs/Solution_Design.md](../docs/Solution_Design.md#b1-build-design).
- Part 2 (built): accounts, categories, settings and sign-in screens in English and Thai, tabs at the bottom. Differences from the loan app that follow Apple: filled tab icons, tinted sidebar icons, archive without confirmation, solid sheets without a grabber.
- UI/UX rule recorded in `AGENTS.md`: the apple-design skill, pinned.

## Checks
| Command | Result |
| --- | --- |
| `npm run check` | Pass, 24 unit tests (final files) |
| `npm run build:prod` | Pass (final files) |
| `npm run test:db` | Pass, 25 tests on a temporary PostgreSQL 18 database (final files) |
| `npm run test:e2e` | Pass, 24 tests in Chromium (final files). WebKit iPhone and iPad profiles passed locally before the review fixes (75 passed, 9 skipped over all projects) |
| `npm audit` | No findings, after overriding `@grpc/grpc-js` to 1.14.7 as the Credit App does; the CI audit now covers all packages |
| Database and API review (Chase) | No High or Medium defects. 146 token cases identical to the loan app; 300 forced database disconnects without a half-saved change |
| Screen review (Chase) | No High or Medium defects. Double taps, lost replies, timeouts and two people editing end in one change or a clear message; nothing personal in browser storage except the sign-in |
| Design review (Echo, apple-design skill) | No Critical. Three High, three Medium and five Low findings, all fixed |
| GitHub run | Pending at commit; the result follows with the next push |

## Not run
- Real Google sign-in: needs the shared sign-in change in MW-Credit-App.
- A real iPhone or iPad, and VoiceOver.
- The sign-out guard in `google-sign-in.ts`: it needs real Firebase.
- Google's current sign-in branding page against our button: check before release.

## Recovery
Revert the commits of this batch. Nothing is deployed and no live database exists.

## Open questions
- Owner confirmation of the starting categories, the currency list and the fixed account currency (recommendations).
- Owner approval for every cloud resource, the DEV and PROD databases, DNS and the shared sign-in change.

## Remaining work
The GitHub run of this batch. Then batch B2: opening balances and transactions.
