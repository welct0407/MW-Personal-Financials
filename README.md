# MW Personal Financials

The app is shown to its users as **MW Wallet**; the test version as **MW Wallet DEV**. The repository and database names keep "Personal Financials".

A small PWA for two people to track accounts, income, expenses, transfers and net worth, with a monthly breakdown by category and a search. Budgets are built but hidden from the screens for the first release. It runs on iPhone, iPad and browser, and reuses the MW Credit App's cloud ecosystem as a separate app.

**Status:** batches B1 (sign-in, accounts, categories, settings), B2 (opening balances, income, expense, refund, transfer, adjustment, foreign-currency entries, balances), B3 (exchange rates, estimates to confirm, whole baht), B4 (budgets, spending, net worth, category icons, Overview), B5 (adding an expense without a connection, kept on the device and sent when the app is open), B6 (default account, merchants, category window, notes with several lines, own order of categories, income without a connection, and the super user opening the other person's app read only or with full control) and B7 (exchange rates from the Bank of Thailand for nine currencies, Categories under More, merchant first and no note in the transaction list, a question before every deletion, closing animation, no Manage Accounts screen) are built. B8 (net worth page with the default account's balance and the loan profit read from the loan app on DEV, no estimates in the website, the default account set inside the account, the logo) is built too; it needed no migration. B9 (work that is paid later, an Income page, four tabs, swipe to mark as paid) is built too; its V7 adds the table `work_entries` and the column `categories.work`. B10 (the bottom bar no longer shifts, newest-first order, a green Work button, colours and a Dates filter in Transactions, and what the loan business owes a person in net worth) is on DEV since 28 December 2026; it needs no migration. B11 (updates apply by themselves, glass Expense and Work buttons, bigger day headings, a language row in the other person's app) has been on DEV since 28 December 2026; it changes the website only. B12 (budgets off the screens, Overview by month with expenses then income by category, search in Transactions) has been on DEV since 29 December 2026; it needs no migration. B13 (tick several unpaid work entries on the Income page and mark them paid together) has been on DEV since 29 December 2026; it needs no migration. B14 (the app opens at once with a saved copy of the last figures) has been on DEV since 30 December 2026; it changes the website only. B15 (the Income page by day, Select All, faster browser tests in CI) has been on DEV since 30 December 2026; it changes the website and CI only. The DEV version is online at `dev-wallet.mw-credit.com` since 26 December 2026 and holds release 1.2.0 since 2 January 2027, with synthetic data, and the details of four accounts copied from PROD at the owner's word ([infrastructure/README.md](infrastructure/README.md)). PROD is at `wallet.mw-credit.com` since release 1.0.0 ([change note](Change%20Logs/CHANGE_NOTES_RELEASE_1.0.0_2026-12-30.md)); release 1.0.1 adds a logo to each account ([change note](Change%20Logs/CHANGE_NOTES_RELEASE_1.0.1_2026-12-30.md)); release 1.0.2 is one more account with its own icon ([change note](Change%20Logs/CHANGE_NOTES_RELEASE_1.0.2_2026-12-31.md)); release 1.0.3 gives the two loan rows in Net Worth the loan app's icon ([change note](Change%20Logs/CHANGE_NOTES_RELEASE_1.0.3_2027-01-01.md)); release 1.1.0 adds accounts for gold, in baht weight and at the daily Thai price ([change note](Change%20Logs/CHANGE_NOTES_RELEASE_1.1.0_2027-01-02.md)), and 1.1.1 gets that price in another person's app, too ([change note](Change%20Logs/CHANGE_NOTES_RELEASE_1.1.1_2027-01-02.md)); release 1.2.0, on PROD with the two before it since 2 January 2027, shows gold's gain in Net Worth and makes Expense red and Work green ([change note](Change%20Logs/CHANGE_NOTES_RELEASE_1.2.0_2027-01-02.md)). See [docs/Solution_Design.md](docs/Solution_Design.md).

**Who sees what:** each account belongs to one person and each person sees only their own transactions and balances. Categories are one shared list both people can edit. A transfer can go to the other person's account and is recorded on both sides; only the sender changes it. The owner has a super user role: a read-only view of the other person's data, and management of the other person's account details. There are no joint accounts.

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
| `scripts/db-test.sh scripts/live-database.test.sh` | Tests the live-database script on a throwaway server |
| `node scripts/publish-hosting.mjs dev check` (or `prod check`) | Inspects the web build of that environment; no network |
| `npm run lint` | Biome lint |
| `npm run check` | Lint, build and unit tests |

## Layout

| Path | Holds |
| --- | --- |
| `apps/pwa/` | React PWA source, service worker, icons |
| `services/api/` | API handler and server; `services/lib/` shared helpers |
| `database/` | Flyway migrations (V1 first schema, V2 transactions, V3 rates, V4 budgets and icons, V5 default account, merchants, category order and acting for another person, V6 online rates, V7 work, V8 account logos, V9 gold); see [database/README.md](database/README.md) |
| `tests/` | Unit and Playwright tests |
| `docs/` | Design and records |
| `Change Logs/` | Change notes |
| `infrastructure/` | Terraform for DEV and PROD and the set-up and release steps: [infrastructure/README.md](infrastructure/README.md) |
| `scripts/` | `db-test.sh` (throwaway database), [`live-database.sh`](scripts/live-database.sh) (the only way to change the live databases), `publish-hosting.mjs` (publish or roll back the web app) |
| `cloudbuild.yaml`, `Dockerfile` | Builds the API image |
| `.github/` | CI workflows and the Release tag workflow; the browser tests run on six parallel machines (parts by measured time, tests marked for where they run), and are left out when nothing changed that they use ([AGENTS](AGENTS.md#checks)) |

## Build settings

Builds read `VITE_BUDGETS` (`on` or `off`, default `off`; any other value stops the build; not set for DEV or PROD, so budgets stay hidden) and `VITE_API_ORIGIN`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_AUTH_DOMAIN`. Values are not kept here. Without them the app opens on "Sign-In Is Not Set Up"; partial or wrong values fail the build. The test-only sign-in exists only in Vite mode `test`.

Development rules: [AGENTS.md](AGENTS.md).
