# MW Personal Financials — solution design

## Status

Proposal approved on 26 December 2026. The repository holds an empty skeleton only. Nothing is deployed and no cloud resource, database, DNS record or Terraform apply exists. The `main` branch is created at commit 2994869.

Approved (26 December 2026): creating `main`, and building batch B1 including the version-one tables, tested only on a temporary database. Still needing separate owner approval: every cloud resource, the DEV and PROD databases, DNS, and the change to the shared sign-in settings in MW-Credit-App.

## Decisions by the owner (26 December 2026)

- **Stack.** PWA (React 19, TypeScript, Vite) on Firebase Hosting; one Node 24 API service per environment on Cloud Run in asia-southeast1; PostgreSQL 18 in new databases `personal_financials_dev` and `personal_financials_prod` on the loan app's existing server; Flyway from V1; the existing Google sign-in with an own allowed list; an own private bucket; Terraform, GitHub Actions, Playwright.
- **Users.** The same two people as the loan app, both from day one.
- **Visibility.** Both users see and edit everything; there are no private accounts. Each account is labelled as one person's or joint.
- **Currency.** Each user has a default currency that new transactions take. It can be changed at any time, for example on a trip.
- **Totals.** Budgets, net worth and other totals are always in Thai baht.
- **Version format.** Major.minor.patch; 1.0.0 is the first release. `package.json` `version` is the only source; `/health` and `build-version.json` report it (`build-version.json` also carries `build`, the content hash). Recommendation: patch for fixes, minor for features, major for a change that breaks existing data or use. Tags are `v1.0.0`.
- **Look and feel.** Follows the latest MW Credit App, iOS style (below).
- **Login.** The same two user accounts as the loan app, as two separate apps (option A below). The owner accepted that login is not automatic between the two.
- **Go-ahead.** Create `main`; build B1 including the version-one tables, tested only on a temporary database.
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

Purpose and key columns only. Baht is a constant, so there is no settings table. V1 holds only B1's six tables (`users`, `currencies`, `accounts`, `categories`, `commands`, `audit_log`); the rest arrive in later migrations with their batches. Exact B1 detail is in the B1 section.

| Table | Purpose and key columns |
| --- | --- |
| `users` | Allowed list: Google identity, default_currency, active |
| `currencies` | code, exponent |
| `fx_rates` | currency, date, rate to baht, source |
| `accounts` | name, type, owner or joint, currency (never changed; archive and recreate instead), archived_at, version |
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
| B1 | Sign-in, allowed list, first schema (six tables), accounts, categories, user settings | A person not on the list is refused; account account currency cannot change; migrations apply from empty |
| B2 | Income and expense, edit, void, balances | Balance equals the sum of entries; a stale version is refused; a void changes the balance and leaves an audit row |
| B3 | Currencies, rates, transfers | Transfer entries net out and stay out of budgets; a non-baht account needs a rate; JPY has no decimals |
| B4 | Budgets and net worth | A budget applies until replaced; past months do not move when a rate changes; net worth shows its rate date |
| B5 | Offline | An offline expense syncs once; a repeated request id returns the stored result; an archived account does not block a queued entry |

## User experience direction (Echo)

**Visual style (owner decision, 26 December 2026).** Follow the latest Credit App, iOS style. Sources, as of R247: Credit App `apps/pwa/src/tokens.css`, `apps/pwa/src/glass.css` and `docs/Branding.md`. They are copied, not shared; this app keeps its own tint. Echo's spec and Byte's build follow.

Name and logo (owner, 26 December 2026): the app is "MW Wallet", and "MW Wallet DEV" for DEV ("Wallet DEV" under the Home Screen icon). The logo is the owner's "M&W" glass wallet, teal for PROD and violet for DEV. The six icon files were made from the two 1254 px sources (kept on the owner's Drive, not in Git) with the Credit App's `scripts/generate-app-icons.mjs`, run with `--out` to a temporary folder: 192 and 512 px transparent, and a 180 px opaque touch icon, because iOS fills transparency with black.

The design rule is the apple-design skill pinned in [AGENTS.md](../AGENTS.md) (owner decision, 26 December 2026).

- A "+" button (top bar, right) opens amount first, then category, then Save. Today, the last account and Expense are prefilled.
- The currency code is always beside the amount and on the Save button, for example "Save JPY 1,200". Tapping it changes that entry only. While the default is not THB, show "New entries: JPY · Change".
- English and Thai from the first real screen, with a per-user switch, as in the loan app.
- Accounts show whose they are in text, never by colour alone.
- Not yet checked on real Safari or an iPhone.

## B1 build design

Archie's design for Byte. Items marked **[R]** are recommendations the owner has not confirmed: the starting categories, the currency list and the fixed account currency. Real Google sign-in stays unproven until the shared sign-in settings are changed in MW-Credit-App with the owner's approval.

### Migration `database/migrations/V1__first_schema.sql`

- Scope: `users`, `currencies`, `accounts`, `categories`, `commands`, `audit_log`; no views. Opening balances belong to B2 (a transaction kind), so the B1 account form has no balance field.
- Schema `app`. Revoke everything on schemas `public` and `app`, and EXECUTE on all functions, from PUBLIC. Grant USAGE on `app` to the API role. CONNECT is revoked from PUBLIC when the database is created (test script now, Terraform later).
- Roles are cluster-wide, created outside the migration; V1 only grants. Names arrive as Flyway placeholders `${owner_role}` and `${api_role}`:

| Environment | Owner (no login) | API runtime |
| --- | --- | --- |
| test | `pf_test_owner` | `pf_test_api` |
| dev | `pf_dev_owner` | `pf_dev_api` |
| prod | `pf_prod_owner` | `pf_prod_api` |

- Flyway connects as a migrator login that is a member of the owner role, with `initSql=SET ROLE <owner>`. V1 starts by raising unless `current_user = '${owner_role}'`. Byte must confirm Flyway checksums the file before placeholder replacement, so one file has one checksum in every environment.

All ids are `uuid`; all times `timestamptz default now()`.

| Table | Columns | Constraints | API role grants |
| --- | --- | --- | --- |
| `currencies` | `code char(3)` PK, `exponent smallint`, `name_en`, `name_th`, `sort_order int` | code `^[A-Z]{3}$`; exponent 0 to 3 | SELECT |
| `users` | `user_id` PK, `email text`, `firebase_uid text` null, `display_name text`, `default_currency` FK default `THB`, `language text`, `active boolean` default true, `version int` default 1, `created_at`, `updated_at` | email unique, lower-cased, trimmed, at most 254; uid unique, at most 128; name 1 to 60; language `en` or `th` | SELECT; UPDATE on `firebase_uid`, `default_currency`, `language`, `version` only; no INSERT |
| `accounts` | `account_id` PK (client-made), `name text`, `account_type text`, `owner_user_id` FK null (null is joint), `currency` FK, `archived_at` null, `version`, `created_at`, `updated_at`, `created_by` FK, `updated_by` FK | name 1 to 60; type in `cash`, `bank`, `card`, `loan`, `other`; unique `lower(name)` where not archived | SELECT, INSERT, UPDATE |
| `categories` | `category_id` PK, `kind text`, `name_en` null, `name_th` null, `sort_order int` default 0, `archived_at`, `version`, `created_at`, `updated_at`, `created_by` null, `updated_by` null | kind `income` or `expense`; at least one name, each 1 to 40; unique `(kind, lower(name_en))` and `(kind, lower(name_th))` where not archived | SELECT, INSERT, UPDATE |
| `commands` | `request_id` PK, `user_id` FK, `operation text`, `payload_hash text`, `response jsonb` null, `created_at` | keys only | SELECT, INSERT, UPDATE on `response` |
| `audit_log` | `audit_id bigint identity` PK, `table_name`, `record_id uuid`, `action`, `before jsonb`, `after jsonb`, `user_id` null, `request_id` null, `at` | action `insert` or `update` | SELECT |

No DELETE or TRUNCATE grant anywhere.

Triggers:
- Before update on `users`, `accounts`, `categories`: require `NEW.version = OLD.version + 1`; set `updated_at`; refuse changes to ids, `created_at`, `created_by`, `accounts.currency`, `categories.kind` and `users.email`; allow `firebase_uid` to change only from null.
- After insert or update on the same three: write `audit_log` through a `SECURITY DEFINER` function with a pinned `search_path`, reading `app.user_id` and `app.request_id` that the API sets with `set_config(..., true)`.
- On `audit_log`: refuse update, delete and truncate.

Additional B1 rules:
- The owner role may correct a person's email or Google identity by hand (the version step and audit row still apply); the API role cannot.
- New categories get sort order 1000 and "Other" 9000; lists sort by order, then name.
- Names refuse invisible and text-direction characters, except inside a valid emoji.
- The user id in the audit log is supplied by the API, so it records what the API reports and is not proof against a stolen API credential.

Seeds **[R]**:
- Currencies: THB, USD, EUR, GBP, SGD, HKD, CNY, AUD, MYR, TWD (exponent 2); JPY, KRW, VND (exponent 0).
- Expense categories (English / Thai): Food & dining / อาหารและเครื่องดื่ม; Groceries / ของสดและของใช้ในบ้าน; Transport / การเดินทาง; Housing / ที่อยู่อาศัย; Utilities / ค่าน้ำค่าไฟ; Phone & internet / โทรศัพท์และอินเทอร์เน็ต; Health / สุขภาพ; Shopping / ช้อปปิ้ง; Entertainment / บันเทิง; Travel / ท่องเที่ยว; Insurance / ประกัน; Family / ครอบครัว; Fees & taxes / ค่าธรรมเนียมและภาษี; Other / อื่น ๆ.
- Income categories: Salary / เงินเดือน; Business / ธุรกิจ; Interest & dividends / ดอกเบี้ยและเงินปันผล; Gifts / ของขวัญ; Other income / รายได้อื่น.

### People

- No person is in Git. Each environment gets two rows (email, display name) inserted as the owner role by a documented parameterised command. On live this is a later owner-authorized step. Tests insert `alex@example.test` and `sam@example.test`.
- First sign-in: when the verified token email matches an active row with a null uid, the API binds it in one statement (`UPDATE ... WHERE email=$1 AND firebase_uid IS NULL AND active`), with revocation checked. Afterwards it matches on uid.
- Refused with 403 `not_allowed`: not listed; inactive; uid known but token email differs from the row; email listed but bound to another uid. A refusal is logged without the email, creates nothing and is fixed by hand.

### API

Token check: port `services/lib/firebase-claims.mjs` and `services/api/session-check.mjs` from the loan app to TypeScript with the same behaviour: `google.com` only, verified email, same claim checks. A check outage returns 503, never a sign-out. Revocation is checked on POST and on first binding, not on GET. The allowed-people lookup runs on every request, with no cache.

Routes (JSON, camelCase):
- `GET /api/session` returns `{user:{userId,displayName,email,defaultCurrency,language,version}, people:[{userId,displayName}], currencies:[{code,exponent,nameEn,nameTh}]}`.
- `GET /api/accounts` and `GET /api/categories` include archived rows; the client filters.
- `POST /api/commands` takes `{requestId, operation, data, expectedVersion?}` and returns `200 {requestId, operation, record, replayed}`.

Operations: `settings.update` (`{defaultCurrency?, language?}`); `account.create` (`{accountId, name, accountType, ownerUserId|null, currency}`); `account.update` (name, type, owner); `account.archive`; `account.restore`; `category.create` (`{categoryId, kind, nameEn?, nameTh?}`); `category.update`; `category.archive`; `category.restore`. Every operation except the two creates requires `expectedVersion`.

Idempotency, one database transaction per command: insert the `commands` row. If the id exists with the same user and payload hash, return the stored response. If it exists with a different user or hash, return 409 `request_id_reused`. Otherwise run `UPDATE ... SET version=version+1 WHERE id AND version=$expected`; zero rows is 404, or 409 `version_conflict` carrying `current`. Store the response and commit. Only successes are stored; any refusal rolls back.

| Status | Codes |
| --- | --- |
| 400 | `invalid_request` (with `field`) |
| 401 | `sign_in_required`, `session_invalid` |
| 403 | `not_allowed`, `origin_denied` |
| 404 | `not_found` |
| 409 | `version_conflict`, `request_id_reused`, `name_taken` |
| 413 | `body_too_large` (limit 16 KiB) |
| 415 | `unsupported_media_type` |
| 503 | `session_check_unavailable`, `service_unavailable` |
| 500 | `internal_error` |

Configuration: required `APP_ENV` (`test`, `dev` or `prod`), `WEB_ORIGINS`, `FIREBASE_PROJECT_ID` and database settings. If any is missing or invalid the process exits at start and logs names only.

Pool: `pg` with max 2, connect 5 s, idle 30 s, `statement_timeout` 5 s, `query_timeout` 7 s, keepalive; copy the loan app's no-op error listeners on pool and client. B1 connects only to the local test cluster; the Cloud SQL IAM connector arrives with the first environment.

### Screens

English and Thai, iOS style, as built from Echo's spec.
- Navigation: tabs stay at the bottom, including on an upright iPad (owner decision, 26 December 2026). Settings and "+" sit at the right of the top bar at every width.
- Sign-in: the standard Google button in the device language. "This Account Has No Access" shows the email and Sign Out. "Unable to Check Sign-In" has Try Again and never signs the person out. A build without web settings opens on "Sign-In Is Not Set Up"; partial or wrong settings fail the build.
- Accounts: grouped by type, owner or Joint and currency shown; no balance until B2. The add and edit sheet has name, type, owner (me, partner, joint) and currency, which defaults to the user's default and is plain text on edit ("Currency can't be changed."). Archive has no confirmation but shows "Account archived" with Undo. Show Archived is a switch, shown only when archived accounts exist; archived rows have Restore.
- Settings: a pushed screen with Back, not a sheet. Default currency, language (applies at once, saved per user), Categories inside it, version, and Sign Out, which asks first.
- Categories: an Expense or Income switch, with add, rename (both language fields, one required), archive with Undo, and restore.
- Differences from the loan app that follow Apple: filled tab icons, tinted sidebar icons, archive without confirmation, solid sheets without a grabber.

### Synthetic sign-in (tests only)

- API: `AUTH_MODE=synthetic` starts only when `APP_ENV=test`, `K_SERVICE` is unset, the database host is loopback or a socket, and the database name is not a `personal_financials_*` live name; otherwise the process exits. The verifier lives in `services/test-support/`, is loaded by dynamic import and is excluded by `.dockerignore`. Token form: `Bearer synthetic:<email>`.
- PWA: the synthetic module is imported only in Vite mode `test`; `vite.config.ts` refuses mode `test` with a non-loopback API address; the build test fails if `dist` or `dist-prod` contains the marker.

### Flyway

Pin version, URL and SHA-256 in `database/toolchain.json`, following the loan app. One script, `scripts/db-test.sh`, starts a throwaway PostgreSQL 18 cluster, creates the test roles and `personal_financials_test`, revokes PUBLIC CONNECT, runs `flyway migrate` then `validate` (with `cleanDisabled=true`, no baseline) and runs `tests/db/*.test.ts`. CI gains a `database` job that installs PostgreSQL 18 and the pinned Flyway and calls the same script. No live runner yet.

### Test plan (Chase reviews)

- SQL: migration applies from empty and validates; the API role cannot DELETE, INSERT users or alter `audit_log`; PUBLIC has nothing; a version skip is refused; currency, kind and email are immutable; each write produces an audit row with user and request id; duplicate live names are refused, an archived name can be reused.
- API: each token refusal (wrong provider, unverified email, expired, outage 503); not listed, inactive, changed email, first binding; replay returns the same response with one row; a changed payload returns 409; a stale version returns 409 with `current`; the 16 KiB limit; missing configuration exits; synthetic mode is refused outside test.
- Browser, one journey: synthetic sign-in, add, edit, archive and restore an account, add a category, switch to Thai, change default currency, reload and see it persist.

## Login across the two apps

**Requirement (owner):** the same two user accounts as the loan app, and signing in to one signs in the other.

**Method: decided, option A (owner, 26 December 2026).** iOS keeps each Home Screen app's storage separate (published sources, not device-tested), so automatic login between two icons is not possible there.

- **A. Two separate apps (chosen).** Same Google accounts; one sign-in per app per device, which persists until sign-out. Signing out of one leaves the other signed in. No loan-app code change beyond the authorized-domains list.
- **B. One installed app with a switcher (not chosen).** Coupled releases, a shared origin and loan-app rework.
- **Rejected:** a custom token or shared cookie, because the loan app's APIs accept only google.com sign-ins.

**Allowed people.** The `users` table is keyed by the Firebase user id, which is the same in both apps, plus verified email. Two rows are entered per environment by an owner-authorized step, never in Git.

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

**Allowed list.** The `users` table is the allowed list (Archie's design; Forge had suggested a secret). The two rows are entered by an owner-authorized step (see Login across the two apps).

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
- Whether the owner accepts hand-typed rates in version one (a recommendation).
- Owner approval for every cloud resource, the DEV and PROD databases, DNS and the shared sign-in change in MW-Credit-App.
