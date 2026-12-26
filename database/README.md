# Database

`V1__first_schema.sql` (batch B1) holds six tables: `users`, `currencies`, `accounts`, `categories`, `commands`, `audit_log`. Design: [../docs/Solution_Design.md](../docs/Solution_Design.md#b1-build-design).

Databases: `personal_financials_dev` and `personal_financials_prod` on the loan app's existing PostgreSQL server. They do not exist yet; creating them needs separate owner approval. Flyway keeps its own history here, starting at V1.

**Test script.** `scripts/db-test.sh` (`npm run test:db`) starts a throwaway PostgreSQL 18 cluster on 127.0.0.1 with random passwords, creates the roles and `personal_financials_test`, revokes PUBLIC CONNECT, runs `flyway migrate` then `validate` (no `clean`, no baseline), runs the command given (default `tests/db/*.test.ts`) and deletes everything. It refuses non-loopback or preset database settings.

**Roles.** Per environment an owner role without login (`pf_<env>_owner`) and an API runtime role (`pf_<env>_api`); Flyway connects as a migrator that is a member of the owner role and runs `SET ROLE`. Roles are created outside the migration, which only grants.

**People.** No person is in Git. The two allowed people are entered by hand per environment, as the owner role, in an owner-authorized step.

The MW Credit App's migration rules apply: migrations are immutable and increasing, run only by a guarded runner with the exact tested commit, and never use `clean`, `repair`, checksum edits or automatic baselining.
