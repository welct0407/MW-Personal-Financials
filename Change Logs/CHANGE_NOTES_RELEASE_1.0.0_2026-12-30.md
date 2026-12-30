# Change notes — release 1.0.0 to PROD, 30 December 2026

## Purpose

Owner, 30 December 2026: "I think the current version is ready for the first release, version 1.0.0. prepare the production environment and push to production." Asked the same day, the owner decided:

- **Loan figures:** "Include them now". PROD counts them in net worth from the start, read from the loan app's PROD.
- **Merge:** both; this repository's work and the loan app's sign-in change go to `main` once their checks pass.
- **Backup:** the same as the loan app (the shared server's daily backups, 7 kept, and 7 days of point-in-time recovery).
- **Colours:** teal, with the PROD logo.

## Contents

Everything of batches B1 to B15, as on DEV. PROD starts empty: the two people, the starting categories and the work categories, and no other data. Nothing is copied from DEV. Budgets stay hidden.

## Changes for PROD

- **API and Terraform:** `LOAN_READ_ORIGIN` and `LOAN_CASH_PERSON` are accepted in `prod` too. Each environment accepts only the loan app's address of the same environment; every other value is refused by both.
- **`scripts/live-database.sh` and `bootstrap.sql`:** work on `personal_financials_prod` too. The name is always written in full. Tests: PROD beside a DEV database in use, from nothing to V7; neither API opens the other's database; `codex-cloud-read` opens neither; DEV stays as it was.
- **`scripts/publish-hosting.mjs`:** needs `dev` or `prod`; refuses a build of the other environment, its icons, its API and its versions.
- **`infrastructure/dns`:** the address `wallet.mw-credit.com`. **`infrastructure/app/prod.tfvars`:** new.
- **Release tag workflow:** makes `v1.0.0` on `main`; refuses a tag that exists or differs from `package.json`.

No new migration, no change of the website's code.

## Checks

| Check | Result |
| --- | --- |
| `npm run check` | Passed, 195 unit tests |
| `terraform test` in `infrastructure/app` | 15 passed |
| `scripts/db-test.sh scripts/live-database.test.sh` | All passed |
| Loan app PROD (R249) against its DEV | The code of the two pages read is the same |
