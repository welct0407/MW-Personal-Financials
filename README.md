# MW Personal Financials

The app is shown to its users as **MW Wallet**; the test version as **MW Wallet DEV**. The repository and database names keep "Personal Financials".

A small PWA for two people to track accounts, income, expenses, transfers, budgets and net worth. It runs on iPhone, iPad and browser, and reuses the MW Credit App's cloud ecosystem as a separate app.

**Status:** batch B1 built (sign-in, accounts, categories, settings) and tested on a temporary local database only. Nothing is deployed, no live database exists and there are no transactions yet. See [docs/Solution_Design.md](docs/Solution_Design.md).

## Commands

| Command | What it does |
| --- | --- |
| `npm ci` | Install dependencies (Node 24) |
| `npm run dev` | Vite dev server on 127.0.0.1 |
| `npm run api` | Start the API with Node |
| `npm run typecheck` | TypeScript checks for app, API and e2e |
| `npm run build` / `build:prod` | Typecheck, then build for dev or prod |
| `npm test` | Unit tests (Node test runner) |
| `npm run test:db` | SQL and API tests on a throwaway PostgreSQL 18 database; needs PostgreSQL 18 and Flyway; runs `scripts/db-test.sh` |
| `npm run test:e2e` | Playwright browser tests; same needs, runs through `scripts/db-test.sh` |
| `npm run lint` | Biome lint |
| `npm run check` | Lint, build and unit tests |

## Layout

| Path | Holds |
| --- | --- |
| `apps/pwa/` | React PWA source, service worker, icons |
| `services/api/` | API handler and server; `services/lib/` shared helpers |
| `database/` | Flyway migrations (V1); see [database/README.md](database/README.md) |
| `tests/` | Unit and Playwright tests |
| `docs/` | Design and records |
| `Change Logs/` | Change notes |
| `.github/` | CI workflows |

## Build settings

Builds read `VITE_API_ORIGIN`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_AUTH_DOMAIN`. Values are not kept here. Without them the app opens on "Sign-In Is Not Set Up"; partial or wrong values fail the build. The test-only sign-in exists only in Vite mode `test`.

Development rules: [AGENTS.md](AGENTS.md).
