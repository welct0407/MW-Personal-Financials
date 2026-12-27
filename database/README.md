# Database

`V1__first_schema.sql` (batch B1) holds six tables: `users`, `currencies`, `accounts`, `categories`, `commands`, `audit_log`. `V2__transactions.sql` (batch B2) adds `transactions` and `entries`, the `account_balances` and `rate_pairs` views (both `security_invoker`) and the deferred checks. Row-level security keeps each person to their own transactions; a transfer to the other person is one transaction, with the receiver fixed at creation. `V3__rates.sql` (batch B3) adds `fx_rates`, the `account_values` view and a last column `is_real` on `rate_pairs`. It sets a lock limit of 5 seconds for itself, so it never waits behind a reader: if it cannot get its locks it fails whole, changes nothing and can be run again. `V4__budgets_and_icons.sql` (batch B4) adds `budgets` (row security: a person reads and writes only their own; no DELETE), the column `categories.icon`, and sets the icon of the starting categories that still have both first names (version + 1). It sets the same 5 second lock limit and fails whole if it cannot get its locks, so it can be repeated. DEV is at V4 since 27 December 2026, so V1 to V4 are fixed: a later change is a new file. Designs: [B1](../docs/Solution_Design.md#b1-build-design), [B2](../docs/Solution_Design.md#b2-build-design).

Databases: `personal_financials_dev` and `personal_financials_prod` on the loan app's existing PostgreSQL server. They do not exist yet; creating them needs the owner's go-ahead. The steps are in [../infrastructure/README.md](../infrastructure/README.md). Flyway keeps its own history here, starting at V1.

**Test script.** `scripts/db-test.sh` (`npm run test:db`) starts a throwaway PostgreSQL 18 cluster on 127.0.0.1 with random passwords, creates the roles and `personal_financials_test`, revokes PUBLIC CONNECT, runs `flyway migrate` then `validate` (no `clean`, no baseline), runs the command given (default `tests/db/*.test.ts`) and deletes everything. It refuses non-loopback or preset database settings.

**Live database.** [`bootstrap.sql`](bootstrap.sql) makes one environment's database and closed roles (also used by the test script); [`people.sql`](people.sql) enters the two people from a private file kept outside Git. Both run only through [`../scripts/live-database.sh`](../scripts/live-database.sh), the one way to change the DEV database on the shared server. `codex-cloud-read` has no access.

**Roles.** Per environment an owner role without login (`pf_<env>_owner`) and an API runtime role (`pf_<env>_api`); Flyway connects as a migrator that is a member of the owner role and runs `SET ROLE`. Roles are created outside the migration, which only grants.

**Super user.** `users.is_super` is set by hand by the owner role, with owner authorization, never by the API (the API role has no grant on it).

**People.** Categories are one shared list seeded by V1, with no per-person copy; either person may change it (the database refuses category writes only with no person set or during a super user view). Every account belongs to one person. No person is in Git. The two allowed people are entered by hand per environment, as the owner role, in an owner-authorized step.

The MW Credit App's migration rules apply: migrations are immutable and increasing, run only by a guarded runner with the exact tested commit, and never use `clean`, `repair`, checksum edits or automatic baselining.
