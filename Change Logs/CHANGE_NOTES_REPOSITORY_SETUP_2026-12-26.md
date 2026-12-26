# Change notes — repository setup, 26 December 2026

## Purpose
Create the MW Personal Financials repository skeleton and its rules, as approved by the owner. No cloud resource, database, DNS or Terraform apply is part of this batch.

## Changes
- `AGENTS.md`, `CLAUDE.md`: rules by reference to the MW Credit App, with the differences for this app.
- `README.md`: purpose, status, commands and layout.
- `docs/Solution_Design.md`: approved stack, decisions, first-version design and batches.
- `database/README.md`: migration rules and status.
- Application skeleton (Byte): `apps/pwa/`, `services/`, `tests/`, build and lint configuration.
- Container and CI (Forge): `Dockerfile`, `.dockerignore`, `.github/workflows/ci.yml`.

## Checks
| Command | Result |
| --- | --- |
| `npm run check` | Pass on the committed files: lint, types, DEV build, 11 unit tests |
| `MW_RELEASE_NUMBER=F001 npm run build:prod` | Pass; no DEV naming in the PROD bundle (Byte, Chase) |
| `npx playwright test --trace off` | Pass on the committed files: 4 tests in Chromium, including offline opening and the update prompt in two tabs |
| `npm audit` | 0 vulnerabilities |
| API probes (Chase) | Pass: every `/api/` route closed (401), unlisted origins refused, malformed requests did not stop the server, no address, header or body logged |
| Build and service worker probes (Chase) | Pass: wrong release numbers refused, repeat builds identical, API responses never cached |
| Playwright with iPhone and iPad WebKit profiles (Forge) | 10 passed, 6 skipped on an earlier working draft, no per-device lines kept; CI must confirm the committed files |
| Container build and run (Forge) | `/health` 200 and `/api/x` 401 on an earlier working draft; not repeated on the committed files |

## Not run
- GitHub CI: it runs on a pull request or a push to `main`, and neither exists yet.
- A real iPhone or iPad: Home Screen install and name, Text Size, sideways safe areas.
- Deployment: nothing is deployed.

## Recovery
This is the first commit and nothing is deployed. Undo by deleting the branch.

## Open questions
- Owner go-ahead to create the DEV database, Cloud Run service, Hosting sites and bucket.
- Owner go-ahead for the version-one tables.

## Remaining work
Create `main`, then batch B1 after the owner's go-ahead.
