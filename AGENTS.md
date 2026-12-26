# AGENTS.md — MW Personal Financials

MW Personal Financials is a small PWA for two people, the owner and a partner. It is a separate app from MW Credit (the loan app) and follows the loan app's development rules.

## Rules come from MW Credit

A session here needs **both repositories attached**: this one and `welct0407/MW-Credit-App`. This overrides the Credit App note that says to attach only that repository. Read the Credit App's pages from the attached checkout, or on GitHub at `https://github.com/welct0407/MW-Credit-App/blob/main/...`. They are the single source of rules; this page does not copy them.

- [AGENTS.md](https://github.com/welct0407/MW-Credit-App/blob/main/AGENTS.md): hard rules on authority, credentials, data, PROD, migrations, publication and records.
- [Development workflow](https://github.com/welct0407/MW-Credit-App/blob/main/project/Documents/Rules/Development_Workflow.md), [PWA orchestration](https://github.com/welct0407/MW-Credit-App/blob/main/project/Documents/Rules/PWA_Orchestration.md) (six-agent team, lean checks), [model mapping](https://github.com/welct0407/MW-Credit-App/blob/main/project/Documents/Rules/Model_Work_Mapping.md).
- [Release workflow](https://github.com/welct0407/MW-Credit-App/blob/main/project/Documents/Rules/Release_Workflow.md) and [release recovery](https://github.com/welct0407/MW-Credit-App/blob/main/project/Documents/Rules/Release_Recovery_Runbook.md).

Where those pages say "this repository", read "this repository" for files and "the Credit App" for rules. The hard safety rules apply here unchanged; read them there.

## What differs here

- **Own everything.** Own repository, databases (`personal_financials_dev`, `personal_financials_prod`), Cloud Run services, Hosting sites, bucket and Terraform state.
- **API language.** TypeScript run directly by Node 24; no separate build step for the API.
- **Own versions.** Major.minor.patch, with `version` in `package.json` as the single source. 1.0.0 is the first release, now in development. Recommendation: patch for fixes, minor for features, major for a change that breaks existing data or use. Tags are `v1.0.0`, so they never collide with the loan app's `Rnnn`.
- **Shared resources belong to MW-Credit-App.** The database server, the sign-in configuration and the DNS zone are owned and changed there, never from this repository.
- **No link between apps.** No direct database connection either way. Any future link is a read-only API.
- **Personal data.** Real personal financial data never goes in Git, tests, logs or DEV. Use synthetic data.
- **Own Flyway history.** The Credit App's migration rules apply; see [database/README.md](database/README.md).

## Does not apply here

AppSheet, `integration-agent/`, AI Collection, and the loan-specific runbooks, dictionary and dashboards.

## Where records live

- Design and decisions: [docs/Solution_Design.md](docs/Solution_Design.md).
- Change notes: `Change Logs/` (template in the Credit App workflow page).
- Deployment pins and environment facts: to be added under `docs/` when a first environment exists.
- Read [README.md](README.md) for commands and layout.

## Checks

`npm run check` runs lint, typecheck, build and unit tests. Browser tests: `npm run test:e2e`.
