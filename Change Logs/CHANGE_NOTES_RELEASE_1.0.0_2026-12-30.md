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
| GitHub run [52758628561](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52758628561) on `c65ba73` | Passed at the first try in 10:04: 195 unit, 182 database and 941 browser tests, 72 skipped |

## What is online

Everything was made from `c65ba73`, each step from its reviewed plan.

| Part | DEV | PROD |
| --- | --- | --- |
| API image | `sha256:12b3f79f42cef2e6a9cb09ee12cfbb3a3e76b43a62ae8085c31bcae939dc7a82`; before it `sha256:831b30ed60d9b7f19d8db3815844ff24e936db38a9deca689dfd2ddfaaee852e` | the same image |
| Database | `personal_financials_dev`, V7, unchanged | `personal_financials_prod`, V1 to V7 applied and validated |
| Website | Hosting version `528322c5b035f685`, unchanged | Hosting version `ee5addb59190e992`, build `34ceabf2348a7069409f9508`; the first, so there is none to go back to |
| Address | `dev-wallet.mw-credit.com` | `wallet.mw-credit.com` |

| Step in PROD | Result |
| --- | --- |
| Backup of the shared server before the first change | `1798636941407`, successful |
| `infrastructure/app`, prefix `prod` | 8 added, then 2 (API and its timer) |
| Database | Two people, one of them super; 14 expense, 5 income and 5 work categories; no account, transaction, work or rate |
| Shared server before and after | Only the new database, its two roles, its login and their memberships are new. No restart |
| Sign-in list (MW-Credit-App) | Exactly the two new addresses; every other setting as before |
| `infrastructure/dns` | 2 added |
| Checks | API: health 200 with the commit, no sign-in 401, another website 403. Website: "MW Wallet", teal icon, own API in the policy, Google's sign-in window opens. Loan app, both addresses: 200 |

## After the release

- `wallet.mw-credit.com` answers with its own certificate since 14:10 UTC. Merged to `main` (`730c564`) and tagged `v1.0.0`.
- The owner signed in, 14:23 UTC: every request of the app answered 200, one entry of data was saved, and both pages of the loan app answered 200. No warning in the log.

## Going back

API: the image before it, in the `tfvars` of the environment. Loan figures off: remove their two lines from `prod.tfvars` and apply. A restore of the shared server would rewind the loan app too; see Recovery in [Solution_Design.md](../docs/Solution_Design.md). PROD data is never deleted without the owner's word.

## Remaining work

None.
