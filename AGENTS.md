# AGENTS.md — MW Personal Financials

MW Personal Financials, shown to its users as **MW Wallet** (owner, 26 December 2026), is a small PWA for two people, the owner and a partner. It is a separate app from MW Credit (the loan app) and follows the loan app's development rules.

## Rules come from MW Credit

A session here needs **both repositories attached**: this one and `welct0407/MW-Credit-App`. This overrides the Credit App note that says to attach only that repository. Read the Credit App's pages from the attached checkout, or on GitHub at `https://github.com/welct0407/MW-Credit-App/blob/main/...`. They are the single source of rules; this page does not copy them.

- [AGENTS.md](https://github.com/welct0407/MW-Credit-App/blob/main/AGENTS.md): hard rules on authority, credentials, data, PROD, migrations, publication and records.
- [Development workflow](https://github.com/welct0407/MW-Credit-App/blob/main/project/Documents/Rules/Development_Workflow.md), [PWA orchestration](https://github.com/welct0407/MW-Credit-App/blob/main/project/Documents/Rules/PWA_Orchestration.md) (six-agent team, lean checks), [model mapping](https://github.com/welct0407/MW-Credit-App/blob/main/project/Documents/Rules/Model_Work_Mapping.md).
- [Release workflow](https://github.com/welct0407/MW-Credit-App/blob/main/project/Documents/Rules/Release_Workflow.md) and [release recovery](https://github.com/welct0407/MW-Credit-App/blob/main/project/Documents/Rules/Release_Recovery_Runbook.md).

Where those pages say "this repository", read "this repository" for files and "the Credit App" for rules. The hard safety rules apply here unchanged; read them there.

## What differs here

- **Own everything.** Own repository, databases (`personal_financials_dev`, `personal_financials_prod`), Cloud Run services, Hosting sites, bucket and Terraform state.
- **API language.** TypeScript run directly by Node 24; no separate build step for the API.
- **Own versions.** Major.minor.patch, with `version` in `package.json` as the single source. 1.0.0 is the first release. Recommendation: patch for fixes, minor for features, major for a change that breaks existing data or use. Tags are `v1.0.0`, so they never collide with the loan app's `Rnnn`; the Release tag workflow makes them, after the release is online and checked.
- **UI/UX follows the apple-design skill** (owner decision, 26 December 2026): https://github.com/dickwu/apple-design-skill, read at commit `1a49b2289d23e34be196334786c8d176827586a5`. Apple's rules in it win; values it marks as its own suggestion do not replace the loan app's tokens, our teal and indigo tints or the 1051 px breakpoint. Clone it outside this repository and read it before design work. Never copy its files here: the pages under `references/hig` hold Apple's copyrighted text and this repository is public. Read a newer version in full before moving the pin. Owner exception, 26 December 2026: on an upright iPad the tab bar stays at the bottom, as in the loan app, not at the top as Apple places it.
- **Shared resources belong to MW-Credit-App.** The database server, the sign-in configuration and the DNS zone are owned and changed there, never from this repository. Only the wallet's own records in that zone are kept here (`infrastructure/dns`, owner, 30 December 2026).
- **No link between apps.** No direct database connection either way. Any link is a read-only API. One exists (owner decisions, DEV 28 December 2026, PROD 30 December 2026): the wallet API reads two pages of the loan app of the same environment with the person's own sign-in token, to add to that person's net worth (1) the unsettled profit, from the partner list, and (2) for the one person named by `LOAN_CASH_PERSON`, what the loan business owes them, from the cash position page (a positive balance is business money and does not count). It keeps only those two figures; the rest of each answer is dropped at once, nothing is stored, and the log holds only outcome words. The loan app is unchanged. Both are off unless `LOAN_READ_ORIGIN` (and for the second `LOAN_CASH_PERSON`) is set. A narrower route in the loan app, returning only the caller's own figures, is recommended (not decided; the owner chose to start PROD without it).
- **Personal data.** Real personal financial data never goes in Git, tests, logs or DEV. Use synthetic data.
- **Own Flyway history.** The Credit App's migration rules apply; see [database/README.md](database/README.md).

## Does not apply here

AppSheet, `integration-agent/`, AI Collection, and the loan-specific runbooks, dictionary and dashboards.

## Where records live

- Design and decisions: [docs/Solution_Design.md](docs/Solution_Design.md).
- Change notes: `Change Logs/` (template in the Credit App workflow page).
- Deployment pins: `infrastructure/app/dev.tfvars` and `prod.tfvars` (API) and the change notes (website); environment facts: [infrastructure/README.md](infrastructure/README.md).
- Read [README.md](README.md) for commands and layout.

## Checks

`npm run check` runs lint, typecheck, build and unit tests. Browser tests: `npm run test:e2e`.

GitHub's check must pass before anything goes on DEV. It leaves the browser tests out when no changed file is used by one: notes, settings of the online services, the loan address, unit and database tests (owner, 28 December 2026). `scripts/browser-tests-needed.ts` holds the list and counts from the last commit that passed; any other file, or any doubt, runs them all. Add a file to the list only when no browser test loads or runs it. To run them anyway, start the workflow with `all_tests`.

Browser tests run on every device unless the test has a tag, `{tag: '@desktop-iphone'}` (not on the iPads) or `{tag: '@desktop'}` (the computer only). A new test gets no mark unless it surely does not depend on the screen (no size, colour, touch, scrolling, focus or tabs). The files are split over machines by measured seconds in `tests/e2e/seconds.json`; renew them with `node scripts/browser-test-part.ts --measure <logs>` from the logs of all parts of a project (owner, 30 December 2026).
