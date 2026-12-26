# MW Personal Financials — solution design

## Status

Proposal approved on 26 December 2026. The repository holds an empty skeleton only. Nothing is deployed and no cloud resource, database, DNS record or Terraform apply exists. The new repository has no `main` branch yet.

Still needing the owner's go-ahead before batch B1: creating the DEV database, the Cloud Run service, the Hosting sites and the bucket, and the version-one tables themselves.

## Decisions by the owner (26 December 2026)

- **Stack.** PWA (React 19, TypeScript, Vite) on Firebase Hosting; one Node 24 API service per environment on Cloud Run in asia-southeast1; PostgreSQL 18 in new databases `personal_financials_dev` and `personal_financials_prod` on the loan app's existing server; Flyway from V1; the existing Google sign-in with an own allowed list; an own private bucket; Terraform, GitHub Actions, Playwright.
- **Users.** The same two people as the loan app, both from day one.
- **Visibility.** Both users see and edit everything; there are no private accounts. Each account is labelled as one person's or joint.
- **Currency.** Each user has a default currency that new transactions take. It can be changed at any time, for example on a trip.
- **Totals.** Budgets, net worth and other totals are always in Thai baht.
- **Version one.** Accounts, income and expenses, transfers, categories, monthly budgets, net worth.
- **Later.** Statement import, slip reading, investments, AI chat, a read-only link to the loan app.

## Stack and reasons

| Part | Choice | Reason | Trade-off |
| --- | --- | --- | --- |
| App | React 19, TypeScript, Vite PWA | Same as the loan app; one codebase for iPhone, iPad and browser | PWA limits below |
| Hosting | Firebase Hosting | Already used and understood | None new |
| API | Node 24, TypeScript run directly | No build step; same runtime as the loan app | Needs Node's type stripping, so only erasable syntax |
| Compute | Cloud Run, asia-southeast1, one service per environment | Scales to zero, cheap for two users | Cold starts |
| Database | PostgreSQL 18, own databases on the loan app's server | No new server cost; strong constraints for money | Shared capacity, shared outages, restore is for the whole server, not one database |
| Migrations | Flyway from V1 | Same guarded runner and rules | Own history |
| Sign-in | Existing Google sign-in, own allowed list | No new identity setup | Configuration is owned by MW-Credit-App |
| Storage | Own private bucket | Future statements and slips, kept apart | Unused in version one |
| Delivery | Terraform, GitHub Actions, Playwright | Same as the loan app | Own state |

PWA limits: no home-screen widgets and no automatic bank notifications. Entries are typed by hand until statement import exists.

## First-version scope

In: accounts, income and expenses, transfers, categories, monthly budgets, net worth, English and Thai.
Later: statement import, slip reading, investments, AI chat, a read-only link to the loan app.

## Who sees what

Both users see and edit every account, transaction and budget. An account shows in text whether it is one person's or joint. Only people on the allowed list can sign in. Each change records who made it.

## Currency

Recommendations from Archie unless marked as an owner decision above.

- The default currency is only a prefill. It is stamped on the device at entry and kept when an offline entry syncs later. Changing it never rewrites records.
- Each transaction keeps the original amount and currency, the amount in the account's currency (the only one balances use) and the baht amount frozen at entry (budgets and reports).
- When currencies differ, the account amount is prefilled from the latest rate, marked as an estimate and corrected from the statement.
- A transfer stores the amount leaving and the amount arriving. Transfers stay out of income, expense and budgets.
- Money is whole minor units with a per-currency exponent (JPY 0, THB 2), never floats.
- Rates are typed by hand in version one. This is a recommendation the owner has seen, not a recorded decision. A non-baht account needs a rate first.
- Net worth uses the latest rate and shows its date. Past budget figures never move.

## Keeping balances right

- No stored balances: a balance is the sum of its entries.
- Opening balance and adjustment are ordinary transaction kinds.
- Edits carry an expected version. Deletes are voids.
- An append-only audit table is written by trigger.
- Every command has a client request id. The same id and payload returns the stored result; the same id with a different payload is refused.
- Only adding an expense works offline. Archived accounts leave the pickers but do not block a queued entry.

## Tables

Purpose and key columns only; no DDL until B1 is approved.

| Table | Purpose and key columns |
| --- | --- |
| `users` | Allowed list: Google identity, default_currency, active |
| `app_settings` | base_currency (THB) |
| `currencies` | code, exponent |
| `fx_rates` | currency, date, rate to baht, source |
| `accounts` | name, type, owner or joint, currency (fixed once used), archived_at, version |
| `categories` | name, kind, archived_at |
| `transactions` | kind, occurred_on, category, original amount and currency, baht amount, is_estimate, note, created by, version, voided_at |
| `entries` | transaction, account, signed amount in account currency; one per income or expense, two per transfer |
| `budgets` | category, effective month, baht amount; applies until replaced |
| `commands` | request id, user, operation, payload hash, result |
| `audit_log` | Append-only record of changes |

SQL owns keys, checks, entry counts and signs, currency immutability, audit and the balance view. The API owns sign-in, validation, idempotency, version checks, rate lookup, and budget and net worth queries.

## Batches and key tests

| Batch | Scope | Key tests |
| --- | --- | --- |
| B1 | Sign-in, allowed list, first schema, accounts, categories, settings | A person not on the list is refused; account currency cannot change once used; migrations apply from empty |
| B2 | Income and expense, edit, void, balances | Balance equals the sum of entries; a stale version is refused; a void changes the balance and leaves an audit row |
| B3 | Currencies, rates, transfers | Transfer entries net out and stay out of budgets; a non-baht account needs a rate; JPY has no decimals |
| B4 | Budgets and net worth | A budget applies until replaced; past months do not move when a rate changes; net worth shows its rate date |
| B5 | Offline | An offline expense syncs once; a repeated request id returns the stored result; an archived account does not block a queued entry |

## User experience direction (Echo)

- A "+" button above the tab bar opens amount first, then category, then Save. Today, the last account and Expense are prefilled.
- The currency code is always beside the amount and on the Save button, for example "Save JPY 1,200". Tapping it changes that entry only. While the default is not THB, show "New entries: JPY · Change".
- English and Thai from the first real screen, with a per-user switch, as in the loan app.
- Accounts show whose they are in text, never by colour alone.
- Not yet checked on real Safari or an iPhone.

## Infrastructure

**Proposal, nothing created.** Forge's plan, awaiting the owner's go-ahead.

**Owned by this repository, one set per environment (dev, prod):**
- Hosting sites `mw-personal-financials-{dev,prod}-737787224638` at `dev-pf.mw-credit.com` and `pf.mw-credit.com`, with their Cloudflare records and a Firebase web app.
- Cloud Run `mw-pf-api-{dev,prod}`, each with its own service account.
- Databases `personal_financials_{dev,prod}`, each with a no-login owner role and a separate runtime role.
- Private bucket `mw-personal-financials-{dev,prod}-737787224638`; Secret Manager entries as needed.

**Once for both:** image repository, build identity and source bucket, and the Terraform state bucket `mw-personal-financials-tfstate-737787224638` with separate prefixes per environment.

**Shared, still owned by MW-Credit-App:** project and APIs, Firebase, sign-in configuration, database server, DNS zone and token.
- Change needed there: add the new hostnames to the fixed `authorized_domains` list in `infrastructure/dev/auth-read.tf`.
- **WARNING.** The additional-domains variable defaults to empty and the committed tfvars do not set it. Applying without its private value would remove the loan app's PROD sign-in domains.
- Record the new consumer in the Credit App's `Environment_Inventory.md` and `infrastructure/ecosystem-shared/README.md`.
- Deploy federation accepts only the loan repository; automatic delivery from this repository would need its own.

**Allowed list.** The `users` table is the allowed list (Archie's design; Forge had suggested a secret). How the first two people get in is settled in B1.

**Isolation.**
- Revoke PUBLIC CONNECT on both databases at creation, before any data, and grant CONNECT only to that environment's roles. Otherwise every login could connect, and `codex-cloud-read` could read every table through `pg_read_all_data`.
- Suggested default, an owner decision: `codex-cloud-read` gets no access.
- Unavoidable access: `postgres`, the `codex-cloud` administrator and project Owners.
- Sign-in tokens of both apps carry the same project audience, so the API checks its own allowed list on every request and excludes the loan app's test account.

**Recovery.** Backups and 7-day point-in-time recovery cover the whole server. An in-place restore would rewind both apps and the agent database. To recover one app: clone or restore to a temporary instance, export that database, load it under a new name, verify, switch, then delete the temporary instance.

**Connections.** The server limit is 200, alert at 160. The loan app's configuration allows about 60 (Forge's calculation), plus agent, Metabase and tools. This app adds at most 16 (two instances with a pool of 4 per environment), briefly double during a deployment.

**Cost.** No new database server; Cloud Run scales to zero; small usage charges. The shared small database tier is the main capacity risk.

**To check live before B1:** current role memberships; whether PUBLIC can connect to `loan_manager_dev`, `mw_agent` and `postgres` (then this app's login could connect there; closing it is a loan-side change); the live authorized-domains list; connection peak and server headroom; name availability; DNS token scope.

## Open questions

- Owner decision: whether `codex-cloud-read` gets any access.
- Owner go-ahead to create the DEV database, Cloud Run service, Hosting sites and bucket.
- Owner go-ahead for the version-one tables.
- Whether the owner accepts hand-typed rates in version one.
- Creating the `main` branch of the new repository.
