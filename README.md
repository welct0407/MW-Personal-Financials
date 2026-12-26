# MW Personal Financials

A small PWA for two people to track accounts, income, expenses, transfers, budgets and net worth. It runs on iPhone, iPad and browser, and reuses the MW Credit App's cloud ecosystem as a separate app.

**Status:** skeleton only. A page shell, a health endpoint, tests and CI exist. Nothing is deployed, no database exists and there are no financial features yet. See [docs/Solution_Design.md](docs/Solution_Design.md).

## Commands

| Command | What it does |
| --- | --- |
| `npm ci` | Install dependencies (Node 24) |
| `npm run dev` | Vite dev server on 127.0.0.1 |
| `npm run api` | Start the API with Node |
| `npm run typecheck` | TypeScript checks for app, API and e2e |
| `npm run build` / `build:prod` | Typecheck, then build for dev or prod |
| `npm test` | Unit tests (Node test runner) |
| `npm run test:e2e` | Playwright browser tests |
| `npm run lint` | Biome lint |
| `npm run check` | Lint, build and unit tests |

## Layout

| Path | Holds |
| --- | --- |
| `apps/pwa/` | React PWA source, service worker, icons |
| `services/api/` | API handler and server; `services/lib/` shared helpers |
| `database/` | Flyway migrations (none yet); see [database/README.md](database/README.md) |
| `tests/` | Unit and Playwright tests |
| `docs/` | Design and records |
| `Change Logs/` | Change notes |
| `.github/` | CI workflows |

Development rules: [AGENTS.md](AGENTS.md).
