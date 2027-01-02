# MW Personal Financials — solution design

## Status

Proposal approved on 26 December 2026. Batches B1 to B15 are complete; B15 (the Income page by day, Select All, faster browser tests in CI) has been on DEV since 30 December 2026. B14 (the app opens at once with its saved copy) has been on DEV since 30 December 2026; it changed only the website. B13 (several unpaid work entries marked as paid together) has been on DEV since 29 December 2026; it changed the API and the website. B12 (budgets off the screens, Overview by month, search) has been on DEV since 29 December 2026; it changed the API and the website. B11 (automatic updates, glass buttons, bigger day headings, a language row in the other person's app, a title on the net worth group) has been on DEV since 28 December 2026; it changed only the website. B10 (shifting bar fixed, order, Income page, green Work button, colours and dates in Transactions, what the loan business owes a person) has been on DEV since 28 December 2026. B9 (work and income, below; on DEV since 28 December 2026 with V7), B8 (net worth page and loan profit, no estimates, default account inside the account, logo; B7: rates from the Bank of Thailand, Categories under More, merchant first in the transaction list, no note in lists, a question before every deletion, animated closing of windows, and no "Manage <name>'s Accounts" in the website; B5: adding an expense without a connection; B6: default account, merchants, category window, notes, own order of categories, income without a connection, and opening the other person's app read only or with full control). The DEV version is online since 26 December 2026 and holds B15 since 30 December 2026 (database V7), with synthetic data only; nothing exists for PROD. The `main` branch is the default.

Approved (26 December 2026): creating `main`, building batch B1 including the version-one tables, and building batch B2 including its new tables, each tested on a temporary database; and creating the online DEV version with its database, DNS records and the two additions to the shared sign-in list. Approved 27 December 2026: releasing B3 with V3, B4 with V4, B5, B6 with V5, and B7 with V6, to DEV. Approved 30 December 2026: release 1.0.0 to PROD ("prepare the production environment and push to production"), with the loan figures, the merge to `main` of both repositories, the shared server's backups and the production colours. Still needing separate owner approval: each later change online.

## Decisions by the owner (26 December 2026)

- **Stack.** PWA (React 19, TypeScript, Vite) on Firebase Hosting; one Node 24 API service per environment on Cloud Run in asia-southeast1; PostgreSQL 18 in new databases `personal_financials_dev` and `personal_financials_prod` on the loan app's existing server; Flyway from V1; the existing Google sign-in with an own allowed list; an own private bucket; Terraform, GitHub Actions, Playwright.
- **Users.** The same two people as the loan app, both from day one.
- **Access (26 December 2026).** Each person enters and sees only their own accounts' balances and their own transactions. A super user role, granted to the owner, can view the other person's data read-only on a separate screen. Balances now, and budgets and net worth later, are per person, always in baht. This replaces the earlier decision "Both users see and edit everything; there are no private accounts; each account is labelled as one person's or joint".
- **Accounts (26 December 2026).** Every account belongs to one person (owner required, never changed, like its currency); only that person's entries can be on it; there is one opening balance per account. There are no joint accounts in this version; they may come later. Each person lists and edits only their own accounts; the super user can also add, edit, archive and restore the other person's accounts (through the API, no balances; until B6 from "Manage Sam's Accounts" in Settings, a screen the website no longer has since B7, the owner decided on 28 December 2026), separate from the read-only view. Live account names are unique per person. An account's currency never changes after it is added; for a wrong currency, archive the account and add it again. No account answer may reveal whether or how much its owner has used it. This replaces the same day's readings that accounts are a shared list, or that both people edit each other's accounts.
- **Transfers between people (26 December 2026).** A transfer can go from the sender's own account to an own account or the other person's. It is one transaction recorded on both sides, neither expense nor income. The other person's account is visible only after that person is chosen as the receiver. This replaces "an expense for the giver and an income for the receiver". Readings told to the owner: only the sender edits or deletes it, and the partner no longer sees or edits the owner's accounts.
- **Currency.** Each user has a default currency that new transactions take. It can be changed at any time, for example on a trip.
- **Totals.** Budgets, net worth and other totals are always in Thai baht.
- **Category icons and budgets (27 December 2026).** Each category gets an icon of recognisable, reasonable size; the set of 40 and one colour for all were accepted the same day. Told to the owner, no objection: each person sets only their own budgets; unspent money is not carried over; an amount already planned for a later month stays; refunds count in the month they arrive; archived accounts count in net worth; a renamed starting category gets no icon until one is chosen.
- **THB without decimals (26 December 2026).** Thai baht is shown without decimals everywhere. Recommendation, told to the owner and not objected to: satang can still be typed, are stored exactly, and show only where that amount is typed or edited (the field, its Save button, Correct Balance).
- **Categories (26 December 2026).** One shared list; both people can add, rename, archive and restore (owner correction, same day, replacing an earlier reading that only the super user could). This replaces the recommendation "categories per person". The super user role gives one thing only: the read-only view.
- **Version format.** Major.minor.patch; 1.0.0 is the first release. `package.json` `version` is the only source; `/health` and `build-version.json` report it (`build-version.json` also carries `build`, the content hash). Recommendation: patch for fixes, minor for features, major for a change that breaks existing data or use. Tags are `v1.0.0`.
- **Look and feel.** Follows the latest MW Credit App, iOS style (below).
- **Login.** The same two user accounts as the loan app, as two separate apps (option A below). The owner accepted that login is not automatic between the two.
- **Go-ahead.** Create `main`; build B1 including the version-one tables, tested only on a temporary database.
- **Version one.** Accounts, income and expenses, transfers, categories, net worth, an Overview by month and a search. Monthly budgets are built and kept (table, API, code) but hidden from the screens for the first release (B12).
- **Later.** Statement import, slip reading, investments, AI chat; the read-only link to the loan app is partly done in B8 (DEV only, two figures since B10; PROD later).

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

In: accounts, income and expenses, transfers, categories, net worth, a monthly breakdown, search, English and Thai. Monthly budgets exist but are hidden for the first release (B12); `VITE_BUDGETS=on` brings them back.
Later: statement import, slip reading, investments, AI chat; the read-only link to the loan app exists for DEV since B8 (loan profit in net worth), PROD later.

## Who sees what

Owner decision, 26 December 2026. Each person enters and sees only their own transactions and entries, and the balances of their own accounts. Every account belongs to one person; each person lists and edits only their own accounts. The super user can also manage the other person's account list through the API and, in full control, in the website (no balances), apart from the read-only view; the separate website screen for it was removed in B7. A transfer to the other person shows that person's live accounts (name, type, currency, no balance) only after they are chosen as receiver; both people see the transfer. Categories are one shared list that both people can edit. A super user (the owner) can view the other person's data read-only on a separate screen and, from B6, can open the other person's app read only or with full control (see "Acting for another person"). Only people on the allowed list can sign in. Each change records who made it. Balances, and later budgets and net worth, are per person.

Each person's Settings carries the notice "{name} can view your transactions and balances, and manage your account list." From B6 the sentence "Only you can change your transactions." is gone, because the super user can change them in full control. By the owner's decision of 27 December 2026 nothing else is added to Settings; the mark is on the transactions (see "Acting for another person").

## Currency

Recommendations from Archie unless marked as an owner decision above.

- The default currency is only a prefill. It is stamped on the device at entry and kept when an offline entry syncs later. Changing it never rewrites records.
- Each transaction keeps the original amount and currency and the baht amount frozen at entry (budgets and reports); its entries keep the amount in each account's currency (the only one balances use). Each transaction therefore implies its own rate.
- When currencies differ, the account amount is prefilled by the rules in the B3 section (a stored rate, else the person's last real pair), marked as an estimate and corrected from the statement or confirmed.
- A transfer stores the amount leaving and the amount arriving. Transfers stay out of income, expense and budgets.
- Money is whole minor units with a per-currency exponent (JPY 0, THB 2), never floats.
- Rates are shared, in the rates table of B3. Up to B6 they were all typed by hand. From B7 the nine currencies the Bank of Thailand publishes (USD, EUR, GBP, JPY, SGD, HKD, CNY, AUD, MYR) are found online for the entry's day and stored like any rate, marked `source = 'bot'`; a rate a person typed for a day always wins. KRW, TWD and VND are not published; the owner decided on 28 December 2026 that they are optional and stay typed by hand.
- Net worth uses the latest rate and shows its date. Past budget figures never move.

## Keeping balances right

- No stored balances: a balance is the sum of its entries.
- Opening balance and adjustment are ordinary transaction kinds; there is at most one opening per account.
- Edits carry an expected version. Deletes are voids.
- An append-only audit table is written by trigger.
- Every command has a client request id. The same id and payload returns the stored result; the same id with a different payload is refused.
- Adding an expense or an income works without a connection (expense B5, income B6). Archived accounts leave the pickers but do not block a queued entry.

## Tables

Purpose and key columns only. Baht is a constant, so there is no settings table. V1 holds B1's six tables (`users`, `currencies`, `accounts`, `categories`, `commands`, `audit_log`); V2 adds `transactions` and `entries` (B2); `fx_rates` arrives in B3 and `budgets` in B4. Exact detail is in the B1 and B2 sections.

| Table | Purpose and key columns |
| --- | --- |
| `users` | Allowed list: Google identity, default_currency, active, default_account_id (V5, B6) |
| `currencies` | code, exponent |
| `fx_rates` | currency, date, currency amount and whole-baht amount of one proportion, removed_at, version (V3, B3); source: `bot` for the Bank of Thailand, empty for typed (V6, B7) |
| `accounts` | name, type, owner (one person, never changes), currency (never changes; archive and add again), logo (V8), archived_at, version |
| `categories` | name, kind, icon (V4), work mark (V7, B9), archived_at |
| `work_entries` | owner, work day, work category, account, amount as typed, note, its one transaction once paid, deleted_at, version (V7, B9) |
| `category_orders` | owner, kind, ordered category ids, version: each person's own order of the categories (V5, B6) |
| `transactions` | kind, occurred_on, category, original amount and currency and baht amount (the original, account and baht amounts live on the transaction and its entries), is_estimate, note, created by, version, voided_at |
| `entries` | transaction, account, signed amount in account currency; one per income or expense, two per transfer |
| `budgets` | owner, expense category, starting month, whole-baht amount or none; applies until the person's next row for that category; updated_by (V5, B6) (V4, B4) |
| `commands` | request id, user, operation, payload hash, result |
| `audit_log` | Append-only record of changes; for_user_id names the person acted for (V5, B6) |

SQL owns keys, checks, entry counts and signs, currency immutability, audit and the balance view. The API owns sign-in, validation, idempotency, version checks, rate lookup, and budget and net worth queries.

## Batches and key tests

| Batch | Scope | Key tests |
| --- | --- | --- |
| B1 | Sign-in, allowed list, first schema (six tables), accounts, categories, user settings | A person not on the list is refused; account currency cannot change; migrations apply from empty |
| B2 | Opening balances, income, expense, refund, transfer, adjustment, foreign-currency entries, balances; edit and void | Balance equals the sum of entries; a stale version is refused; a void changes the balance and leaves an audit row |
| B3 | Rates table and screen, baht value of foreign accounts, list of estimates to confirm, THB shown without decimals | A rate is stored by date and a second live one for the same day is refused; an estimate leaves the list when confirmed; a stored rate beats an older own pair |
| B4 | Budgets, spending, net worth, category icons, Overview | A budget applies until replaced and setting a month never touches a later one; past months do not move when a rate changes; net worth shows its oldest rate date and names accounts left out; the category screen lists exactly what its figure adds up |
| B5 | Adding an expense without a connection | An offline expense is sent once, even after a lost reply or a closed app; a repeated request id returns the stored result; an archived account does not block a waiting entry; nothing of another person is shown or sent |
| B6 | Default account, merchants, category window, notes, own order, income offline, the other person's app | See the B6 section |
| B7 | Rates from the Bank of Thailand, Categories under More, merchant first and no note in lists, a question before deleting, closing animation, no Manage Accounts screen | V6 on empty and on V5 data; a typed rate wins and a removed one is not added again; a failed, wrong or late answer falls back; the form suggests an amount; the B6 API and website on V6 |

## User experience direction (Echo)

**Visual style (owner decision, 26 December 2026).** Follow the latest Credit App, iOS style. Sources, as of R247: Credit App `apps/pwa/src/tokens.css`, `apps/pwa/src/glass.css` and `docs/Branding.md`. They are copied, not shared; this app keeps its own tint. Echo's spec and Byte's build follow.

Name and logo (owner, 26 December 2026): the app is "MW Wallet", and "MW Wallet DEV" for DEV ("Wallet DEV" under the Home Screen icon). The logo is the owner's "M&W" glass wallet, teal for PROD and violet for DEV. The six icon files were made from the two 1254 px sources (kept on the owner's Drive, not in Git) with the Credit App's `scripts/generate-app-icons.mjs`, run with `--out` to a temporary folder: 192 and 512 px transparent, and a 180 px opaque touch icon, because iOS fills transparency with black.

The design rule is the apple-design skill pinned in [AGENTS.md](../AGENTS.md) (owner decision, 26 December 2026).

- A "+" button (top bar, right) opens amount first, then category, then Save. Today, the last account and Expense are prefilled.
- The currency code is always beside the amount and on the Save button, for example "Save JPY 1,200". Tapping it changes that entry only. While the default is not THB, show "New entries: JPY · Change".
- English and Thai from the first real screen, with a per-user switch, as in the loan app.
- Accounts show whose they are in text, never by colour alone.
- Not yet checked on real Safari or an iPhone.

## Access: each person's own data

Owner decision, 26 December 2026 (see "Who sees what"). Archie's design, which overrides any older access wording in the B1 and B2 sections. **[R]** marks recommendations the owner has been told about but has not expressly confirmed: the super user's view covers the whole book (accounts, balances, income, transfers); no history of individual views.

### Ownership keys

- Every account, transaction, entry and command belongs to exactly one person; categories are one shared list (below). `owner_user_id` is `NOT NULL` and never changes. For accounts the owner is the person who adds it; for transactions, entries and commands it is the signed-in person; `ownerUserId` is in no payload.
- Composite keys tie rows together: `entries (owner_user_id, account_id)` references `accounts`, so only an account's owner can have entries on it; `entries (owner_user_id, transaction_id)` references `transactions`; `transactions (category_id, category_kind)` references `categories` (shared, no owner).
- Balances, rate hints, `lastUsedAt` and `recentCount` are per person automatically, because the views are `security_invoker`.
- Transfers between people: see "Transfers between people" below.
- Accounts (owner decision, 26 December 2026): each belongs to one person; no joint accounts in this version (they may come later, which would need a "book" key rather than a null owner). Each person edits only their own accounts; the super user can also add, edit, archive and restore the other person's. Live names are unique per person: `(owner_user_id, lower(name))`. The currency never changes after it is added. No account answer may reveal whether or how much its owner has used it.
- Balances: the balance of an account is the sum of its entries, all the owner's. The owner and the super user's view see it; the other person sees the account's details without a balance. There is one opening balance per account.
- Categories (owner decision, 26 December 2026): one shared list, no owner column; V1 holds it with the seed. Any signed-in listed person may read, add, rename, archive and restore. There is no `is_super` check for categories; the database refuses category writes only when no person is set or during a super user view. `recentCount` stays per person.

### Names and error answers

- Live account names are unique per person: `(owner_user_id, lower(name))` where not archived, so both people can have a "Cash". Live category names are unique in the shared list: `(kind, lower(name_en))` and `(kind, lower(name_th))`.
- Another person's id answers 404 `not_found`, exactly like an id that does not exist. `version_conflict` carries `current` only from the caller's own rows.
- A request id used by the other person answers 409 `request_id_reused`, as for the caller's own mismatch. `runCommand` must handle "no visible row" in the replay lookup (it would otherwise read `first.user_id` and crash).
- A client-made id that collides with the other person's answers `invalid_request`.

### Row-level security

On `commands`, `transactions` and `entries` per person (a transfer also shows to its receiver). On `accounts`, writes are for the owner and a super user; reads outside a view include the other person's account details, which the API returns only as transfer targets and for a super user's account management. On `categories`, everyone signed in reads and writes. Writes are refused when no person is set or during a super user view. All of it is keyed on the transaction-local setting `app.user_id` (already set per transaction by `database.read` and `database.write`, which replace `inTransaction`, so it works with the pool).
- Per-person read policy: `owner_user_id = (SELECT app.person())`; the additions for transfers are below.
- Per-person write policies: `owner_user_id = (SELECT app.writer())`, which is empty during a view.
- `app.person()` returns `app.view_user_id` only when the acting user has `is_super`; otherwise `app.user_id`.
- Tables are not forced, so the owner role and the audit function still work. The API role's SELECT on `audit_log` is revoked.
- Every API read moves from `pool.query` into a `BEGIN READ ONLY` transaction helper that sets the person. A query outside the helper returns nothing, so it fails closed.

### Super user and the read-only view

- Storage: `users.is_super boolean NOT NULL DEFAULT false`. The API role has no grant on the column and `guard_update` refuses a change unless `current_user` is the owner role. It is set by hand with the people-entry command, never by the API.
- Viewing: GET `/api/accounts` (balances only), `/api/categories` and `/api/transactions` accept `?as=<userId>`. `isSuper` is re-read from the database on every request; without it the answer is 404 `not_found`. The read runs read-only with `app.view_user_id` set, SQL checks `is_super` again, and the response echoes `viewing: {userId, displayName}` with only that person's rows.
- Writes: `POST /api/commands` never accepted a person up to B5. From B6 it accepts exactly one query, `for`, from a super user (see "Acting for another person"). During a view, the read-only transaction and the write policies still both refuse writes.

### Session, settings and disclosure

- `/api/session`: adds `user.isSuper`; `people` lists the other active people by name, as transfer targets, each with `canView` (true only for a super user); adds `viewers: [{displayName}]`, the active super users other than the caller.
- Disclosure: each person's Settings shows a permanent row, "{name} can view your transactions and balances, and manage your account list." (B6 removed the sentence "Only you can change your transactions."). Individual views are not written to the database; the API request log records viewer and target ids, with no data.
- Default currency and language stay per person; a view uses the viewer's language (B11: the viewer can switch it, in memory only). Budgets and net worth later are per person, in baht, with the same owner column and policies. There is no household total.
- Client memory: a view is a separate in-memory state, never merged into the session's own data. It shows a permanent banner, "Viewing <name>, read only", with Exit, and has no add, edit or delete controls. Exit, sign-out and reload drop it. A response whose `viewing.userId` does not match the current target is discarded.
- Screens: no Owner field when adding an account (the owner is the signed-in person); the other person's accounts appear only as transfer targets after choosing that person, and (B1 to B6) for the super user under "Manage Sam's Accounts" without balances, a screen B7 removed; the disclosure row in Settings; for the super user a "View <name>" row that opens the read-only view.

### Transfers between people

Owner decision, 26 December 2026; Archie's design, built in B2. Each person lists and edits only their own accounts; categories stay shared.

- One transaction owned by the sender; each entry belongs to its account's owner. Two linked transactions would need a second version, void and sync rule. Both balances change together; both people see it. It is neither expense nor income.
- `transactions` adds `counterparty_user_id` (null, FK to users, `<> owner_user_id`, null unless `kind = 'transfer'`) and a partial index `(counterparty_user_id, occurred_on DESC, created_at DESC, transaction_id DESC)`. Read policy: `(SELECT app.person()) IN (owner_user_id, counterparty_user_id)`; write policies stay `owner_user_id = app.writer()`.
- `entries`: `owner_user_id` stays the account's owner (FK `(owner_user_id, account_id)` to accounts); new `transaction_owner_user_id uuid NOT NULL` with the transaction FK `(transaction_owner_user_id, transaction_id)`. Read policy `(SELECT app.person()) IN (owner_user_id, transaction_owner_user_id)`; insert and update policies `transaction_owner_user_id = (SELECT app.writer())`.
- What each side sees: the sender sees the header and both lines. The receiver sees the sender's name, own account, amount received, date and note, never the sender's account or the amount sent (line 1 is hidden by policy).
- Nobody can take money out of another person's account; the database enforces it. Row check on entries: `owner_user_id = transaction_owner_user_id OR (line_no = 2 AND amount > 0)`, so line 1 is always the writer's own account. `check_transaction` adds `transactions_counterparty`: `counterparty_user_id` equals line 2's owner when that differs from the transaction owner, otherwise null. Grants add INSERT (not UPDATE) of `counterparty_user_id`; `entries.owner_user_id` and `transaction_owner_user_id` get no UPDATE grant.
- The API reads the entry owner and counterparty from the target account's row, never from the payload. An unknown or closed `toAccountId` (including another person's archived account) answers 400 `invalid_request`.
- Balances and hints: `account_balances` adds `e.owner_user_id = (SELECT app.person())`, so a sender never gets a balance for the receiver's account. `rate_pairs` adds `t.owner_user_id = app.person()` to each part. `lastUsedAt` counts only transactions the person owns, so an incoming transfer does not reorder the receiver's pickers. The account filter accepts own accounts only.
- Locks: `hold_accounts` answers true or false and holds nothing unless the first account is the person's own; otherwise it locks every wanted account that exists, own or not, in account-id order; an edit passes old and new accounts in one call. Order everywhere: command row, transaction row, then accounts. Two people sending to each other take locks in the same order, so there is no deadlock; the receiver's adjustment takes the same lock.
- Target accounts: `GET /api/other-accounts?userId=<id>`, for any signed-in person and another active person; refused with `as`. A normal user gets live accounts only, with exactly four fields: `accountId`, `name`, `accountType`, `currency`. Archived accounts, `archivedAt` and `version` are returned only to the super user, who needs them to manage accounts. Never a balance or last use. `GET /api/accounts` returns own accounts only. V1 accounts read policy: `owner_user_id = app.person() OR app.writer() IS NOT NULL`, so the database exposes the other person's account details, not entries, outside a view. One extra read policy on accounts, `read_sent_to`, lets a view name the account a transfer went to. What the sender learns: names, types, currencies and archived state of the receiver's accounts.
- Editing: only the sender edits, voids or restores, for both sides; the receiver's update, void or restore answers 403 `not_yours`, checked before the versioned update. The receiver is fixed at creation: `counterparty_user_id` and `entries.owner_user_id` never change (no UPDATE grant), and a new target account must belong to the same person as before. Line 2's `account_id` and amount are updated in place; one version. For a line on the other person's account, the transactions read adds `accountName` and `currency` for the sender only. The receiver sees changes at the next refresh; a void leaves their list and balance and shows under Deleted.
- Currencies: `accountAmount` leaves in the sender's account currency, `toAmount` arrives in the receiver's. Same currency: they must cancel. Different: the sender types the received amount (prefilled from their own last pair) and may mark it an estimate. Transfers carry no baht amount. The receiver sees the received amount and flag, cannot correct it, and uses Correct Balance or asks the sender.
- Super user: V1 function `app.super_writer()` (acting person active, `is_super`, not in a view). Accounts insert and update policies: `owner_user_id = app.writer() OR app.super_writer()`. Transactions and entries get no such exception, so no transaction can be written for the other person. `account.update`, `account.archive`, `account.restore` and `account.create` with `ownerUserId` on the other person's accounts need `isSuper`, otherwise 404. The view shows a shared transfer exactly as the viewed person sees it.
- Tests, SQL as the API role: a negative line, a line 1, or a non-transfer line in the other person's account is refused; a mismatched counterparty is refused; the receiver cannot update or void or read line 1; the sender gets no balance row for the receiver's account; a non-super cannot update the other person's account, a super can but cannot insert a transaction for them. API: both balances move once and a replay does not move them again; edit of amount, edit of target, void and restore show on both sides; opposite transfers in parallel complete; an adjustment racing a transfer lands on its target; an archived or unknown target gives the same refusal; `other-accounts` returns exactly the four fields to a normal user, and archived rows and `version` only to the super user; the receiver's command answers `not_yours`; the view shows the viewed person's side only.

### What a bug could still leak

- A wrong or missing filter in one query: nothing, because the policies filter.
- A bug in the single identity lookup, or in the helper that sets `app.user_id`: everything. The database trusts the API for who is asking.
- The `users` table is not covered, so names, emails, language and default currency are open to both people.
- A view or function created without `security_invoker` would bypass the policies.

### Tests

- SQL as the API role with `app.user_id` set to A: cannot select, insert or update B's rows in any of the four per-person tables; `categories` writes are refused with no person set and during a super view; with no setting, sees nothing; cannot set `is_super`; cannot read `audit_log`; with a view id but no `is_super`, sees only its own rows; with a super view, reads B's rows and every write fails; an entry that mixes owners is refused by the keys.
- API as a normal user: every route and command with B's account, category and transaction ids returns 404 and changes nothing; `?as=B` returns 404; B's request id returns `request_id_reused`; a second live account of the same person with the same name is refused (`name_taken`), while the other person may use that name.
- API as the super user: `?as=B` returns only B's data; a command naming B's ids returns 404; `as` on POST is ignored or refused.
- Session: `people` and `viewers` are right for each person.
- Browser: enter the view, see no edit controls, exit, and own data is unchanged.

## B1 build design

Archie's design for Byte. Items marked **[R]** are recommendations the owner has not confirmed: the starting categories, the currency list and the fixed account currency (never changes). Real Google sign-in stays unproven until the shared sign-in settings are changed in MW-Credit-App with the owner's approval.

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
| `users` | `user_id` PK, `is_super boolean NOT NULL DEFAULT false` (no API grant), `email text`, `firebase_uid text` null, `display_name text`, `default_currency` FK default `THB`, `language text`, `active boolean` default true, `version int` default 1, `created_at`, `updated_at` | email unique, lower-cased, trimmed, at most 254; uid unique, at most 128; name 1 to 60; language `en` or `th` | SELECT; UPDATE on `firebase_uid`, `default_currency`, `language`, `version` only; no INSERT |
| `accounts` | `account_id` PK (client-made), `name text`, `account_type text`, `owner_user_id` FK `NOT NULL`, immutable, `currency` FK (never changes), `archived_at` null, `version`, `created_at`, `updated_at`, `created_by` FK, `updated_by` FK | name 1 to 60; type in `cash`, `bank`, `card`, `loan`, `other`; unique `(owner_user_id, lower(name))` where not archived; unique `(owner_user_id, account_id)` for the entry key | SELECT, INSERT, UPDATE |
| `categories` | `category_id` PK, `kind text`, `name_en` null, `name_th` null, `sort_order int` default 0, `archived_at`, `version`, `created_at`, `updated_at`, `created_by` null, `updated_by` null | kind `income` or `expense`; at least one name, each 1 to 40; unique `(kind, lower(name_en))` and `(kind, lower(name_th))` where not archived | SELECT, INSERT, UPDATE |
| `commands` | `request_id` PK, `user_id` FK, `operation text`, `payload_hash text`, `response jsonb` null, `created_at` | keys only | SELECT, INSERT, UPDATE on `response` |
| `audit_log` | `audit_id bigint identity` PK, `table_name`, `record_id uuid`, `action`, `before jsonb`, `after jsonb`, `user_id` null, `request_id` null, `at` | action `insert` or `update` | none (SELECT revoked; see Access) |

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

Seeds **[R]**, inserted by V1 into the one shared list (see Access):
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
- `GET /api/session` returns `{user:{userId,displayName,email,defaultCurrency,language,version,isSuper}, people:[{userId,displayName}] (everyone gets the other person's userId and displayName only, no email, language or default currency; inactive people are left out of the names and cannot be viewed or sent to), viewers:[{displayName}], currencies:[{code,exponent,nameEn,nameTh}]}`.
- `GET /api/accounts` and `GET /api/categories` return the lists including archived rows (the client filters). Accounts return `ownerUserId` for all, and `balance` and `lastUsedAt` only for the reader's own accounts (or the viewed person's with `?as=`); own accounts also return `hasOpening`. There is no `hasEntries`.
- `POST /api/commands` takes `{requestId, operation, data, expectedVersion?}` and returns `200 {requestId, operation, record, replayed}`.

Operations: `settings.update` (`{defaultCurrency?, language?}`); `account.create` (`{accountId, name, accountType, currency}`; the owner is the signed-in person); `account.update` (name, type; either person may edit any account's details); `account.archive`; `account.restore`; `category.create` (`{categoryId, kind, nameEn?, nameTh?}`); `category.update`; `category.archive`; `category.restore`. Every operation except the two creates requires `expectedVersion`.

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

Pool: `pg` with max 2, connect 5 s, idle 30 s, `statement_timeout` 5 s, `query_timeout` 7 s, keepalive; copy the loan app's no-op error listeners on pool and client. The database is set in one of two ways, never both (`services/lib/config.ts`): `DB_INSTANCE` (the shared Cloud SQL server, signed in with the service's own Google identity through Google's connector, no password, never in the test environment), or `DB_HOST` with `DB_PORT` and `DB_PASSWORD` (a server on this machine, for local and test runs). Any failure to connect, whatever the reason, answers 503 `service_unavailable`. The link is opened by the first request and shared; a failed one is dropped so the next request opens a new one (`cloud-sql.ts`). Only when a link that worked before fails, and nothing was sent yet, the request is tried once more with a new link; never after a timeout (`database.ts`).

### Screens

English and Thai, iOS style, as built from Echo's spec.
- Navigation: tabs stay at the bottom, including on an upright iPad (owner decision, 26 December 2026). Settings and "+" sit at the right of the top bar at every width.
- Sign-in: the standard Google button in the device language. "This Account Has No Access" shows the email and Sign Out. "Unable to Check Sign-In" has Try Again and never signs the person out. A build without web settings opens on "Sign-In Is Not Set Up"; partial or wrong settings fail the build.
- Accounts: grouped by type, currency shown; no balance until B2. The add and edit sheet has name, type and currency, which defaults to the user's default and is plain text on edit ("Currency can't be changed."). Archive has no confirmation but shows "Account archived" with Undo. Show Archived is a switch, shown only when archived accounts exist; archived rows have Restore.
- Settings: a pushed screen with Back, not a sheet. Default currency, language (applies at once, saved per user), Exchange Rates, version, and Sign Out, which asks first.
- Categories: an Expense or Income switch. Everyone sees the shared list; add, rename (both language fields, one required), archive with Undo and restore are offered to both people. The screen shows the line "Shared list. Changes apply to everyone."
- Differences from the loan app that follow Apple: filled tab icons, tinted sidebar icons, archive without confirmation, solid sheets without a grabber.

### Synthetic sign-in (tests only)

- API: `AUTH_MODE=synthetic` starts only when `APP_ENV=test`, `K_SERVICE` is unset, the database host is loopback or a socket, and the database name is not a `personal_financials_*` live name; otherwise the process exits. The verifier lives in `services/test-support/`, is loaded by dynamic import and is excluded by `.dockerignore`. Token form: `Bearer synthetic:<email>`.
- PWA: the synthetic module is imported only in Vite mode `test`; `vite.config.ts` refuses mode `test` with a non-loopback API address; the build test fails if `dist` or `dist-prod` contains the marker.

### Flyway

Pin version, URL and SHA-256 in `database/toolchain.json`, following the loan app. One script, `scripts/db-test.sh`, starts a throwaway PostgreSQL 18 cluster, creates the test roles and `personal_financials_test`, revokes PUBLIC CONNECT, runs `flyway migrate` then `validate` (with `cleanDisabled=true`, no baseline) and runs `tests/db/*.test.ts`. CI gains a `database` job that installs PostgreSQL 18 and the pinned Flyway and calls the same script. No live runner yet.

### Test plan (Chase reviews)

- SQL: migration applies from empty and validates; the API role cannot DELETE, INSERT users or alter `audit_log`; PUBLIC has nothing; a version skip is refused; currency, kind and email are immutable; each write produces an audit row with user and request id; duplicate live account names are refused per person and duplicate live category names overall, an archived name can be reused; access tests are in the Access section.
- API: each token refusal (wrong provider, unverified email, expired, outage 503); not listed, inactive, changed email, first binding; replay returns the same response with one row; a changed payload returns 409; a stale version returns 409 with `current`; the 16 KiB limit; missing configuration exits; synthetic mode is refused outside test.
- Browser, one journey: synthetic sign-in, add, edit, archive and restore an account, add a category, switch to Thai, change default currency, reload and see it persist.

## B2 build design

Archie's design for Byte, read against the code as built at 98f9a6e. Owner approval, 26 December 2026: B2 including its new tables, on a temporary database only. **[R]** marks recommendations not confirmed by the owner: no rates table yet, a transfer fee as a separate expense, no "spent by" field, no future dates.

### Rates **[R]**

- No `fx_rates` table in B2 (it arrives in B3, below). Each transaction stores the actual amounts in every currency involved, so its rate is implied.
- The app prefills a converted amount from the last transaction with the same currency pair; the first time, the person types it.
- Later: B3 rates and estimates (built, see its section); B4 budgets and net worth (built, see its section); B5 adding an expense without a connection (built, see its section).

### `V2__transactions.sql`

V1 stays unchanged. V2 starts with the same owner-role guard. Every B2 table carries `owner_user_id` `NOT NULL` with the composite keys, policies and `security_invoker` views described in the Access section. It adds `ALTER TABLE app.categories ADD CONSTRAINT categories_id_kind_key UNIQUE (category_id, kind)`.

`app.transactions`:

| Column | Type and rule |
| --- | --- |
| `transaction_id` | `uuid`, PK `transactions_pkey`, client-made |
| `kind` | `text`: `opening`, `expense`, `refund`, `income`, `transfer`, `adjustment` |
| `occurred_on` | `date`, `>= '2000-01-01'` |
| `category_id` | `uuid`, null |
| `category_kind` | `text GENERATED ALWAYS AS (CASE WHEN kind IN ('expense','refund') THEN 'expense' WHEN kind = 'income' THEN 'income' END) STORED` |
| `original_currency` | `char(3)` null, FK `transactions_original_currency_fkey` to currencies |
| `original_amount` | `bigint` null, 1 to 999999999999 |
| `baht_amount` | `bigint` null, 0 to 999999999999 |
| `is_estimate` | `boolean`, default false |
| `note` | `text` null, trimmed, 1 to 200 characters |
| `voided_at` | `timestamptz` null |
| `version`, `created_at`, `updated_at`, `created_by`, `updated_by` | as on `accounts` |

- FK `transactions_category_fkey (category_id, category_kind)` references `categories (category_id, kind)`; this enforces the category kind with no trigger.
- CHECK `transactions_shape`: `category_id`, `original_currency`, `original_amount` and `baht_amount` are all present for `expense`, `refund` and `income`, and all null otherwise.
- CHECK: `is_estimate` is false for `opening` and `adjustment`.
- Index `(occurred_on DESC, created_at DESC, transaction_id DESC)`.

`app.entries`:

| Column | Type and rule |
| --- | --- |
| `transaction_id` | `uuid`, FK to transactions |
| `line_no` | `smallint`, 1 or 2; PK `(transaction_id, line_no)` |
| `account_id` | `uuid`, FK `entries_account_id_fkey` |
| `amount` | `bigint`, non-zero, absolute value at most 999999999999 |

Index on `(account_id)`. An entry has no currency column; its currency is its account's, which V1 makes immutable.

Grants to the API role: SELECT and INSERT on both tables; UPDATE on transactions for `occurred_on`, `category_id`, `original_currency`, `original_amount`, `baht_amount`, `is_estimate`, `note`, `voided_at`, `version`, `updated_by`; UPDATE on entries for `account_id`, `amount`; no DELETE.

Triggers:
- `guard_update('transaction_id','kind','created_at','created_by')` on transactions.
- `write_audit('transaction_id')` on both tables; entry audit rows carry `table_name` `entries`.
- One deferred constraint trigger function, `app.check_transaction()`: `AFTER INSERT OR UPDATE` on both tables, `DEFERRABLE INITIALLY DEFERRED`, raising SQLSTATE 23514 with a `CONSTRAINT` name. Per transaction, voided ones included, it checks:
  - `transactions_entries`, entry count and signs: `expense` one negative; `refund` and `income` one positive; `opening` and `adjustment` one, either sign; `transfer` line 1 negative (the sender's own account) and line 2 positive on a different account, own or the other person's (see Transfers between people), the two summing to zero when the accounts share a currency.
  - `transactions_amounts`: if original currency equals account currency, the absolute entry equals `original_amount`; if the account currency is THB, `baht_amount` equals the absolute entry; if the original currency is THB, `baht_amount` equals `original_amount`.
  - `transactions_one_opening`: at most one non-void opening per account (the API also locks the account row first).
  - `transactions_touched`: the parent's `updated_at = now()`, so entries never change without a version bump.

Views (SELECT granted):
- `app.account_balances (account_id, balance)`: sum of entries of non-void transactions, cast to `bigint`.
- `app.rate_pairs (occurred_on, created_at, from_currency, from_amount, to_currency, to_amount)` from non-void rows: original to account currency; account currency to THB; transfer line 1 to line 2.

### Kinds and rules

- **Opening:** one per account, editable and voidable, with a date the person chooses (default today); an ordinary dated entry.
- **Refund:** from B6 the app can no longer add one; refunds saved before stay refunds and can be edited and deleted, and the API still accepts the kind. It is its own kind with an expense category; B4 subtracts it from spending, in the month of its own date.
- **Transfer fee [R]:** no fee field; a fee is a separate expense.
- **Adjustment ("Correct balance"):** create sends `targetBalance`; the API locks the account, stores the difference and refuses zero with 409 `no_change`.
- **Card and loan accounts:** balances are stored naturally, so debt is negative. Screens show "Owed 1,200" for a negative balance and "In credit" for a positive one; the opening form asks for "Amount owed". Paying a card is a transfer into it.
- **Kind never changes.** A wrong kind is voided and re-entered.
- **Person [R]:** `created_by` only; no "spent by" column.
- **Dates [R]:** `occurredOn` is the device's local calendar date as `YYYY-MM-DD`, never converted. The API refuses dates after the server's UTC date plus one day; no future entries.
- **Baht amount:** the client computes prefills in integer arithmetic, rounding half up to the target currency's minor unit. The API never converts; it only checks the equalities above. The amount is frozen at create and changes only by an explicit edit.
- **`isEstimate`:** allowed only when the original and account currencies differ, or a transfer crosses currencies. An ordinary edit that sets the real amount clears it.
- **Archived accounts and categories:** the API does not refuse them (matches the B5 rule). Pickers hide them; an edit still shows its current archived value.
- **Archiving an account with a balance:** allowed, after a confirmation that shows the balance.

### API

Operations on `POST /api/commands`: `transaction.create`, `transaction.update` (full replacement; no `kind`), `transaction.void`, `transaction.restore`. All except create take `expectedVersion`.

Fields:
- All kinds: `transactionId`, `kind`, `occurredOn`, `accountId`, `note`.
- `expense`, `refund`, `income`: `categoryId`, `originalCurrency`, `originalAmount`, `accountAmount`, `bahtAmount`, `isEstimate`. All positive; the API sets the sign.
- `transfer`: `toAccountId`, `accountAmount`, `toAmount`, `isEstimate`.
- `opening`: signed `accountAmount`.
- `adjustment`: `targetBalance` on create, signed `accountAmount` on update.
- Amounts are JSON integers in minor units. A field that does not belong to the kind is `invalid_request`. The parser and the client's `Change` type must accept numbers and booleans.

Behaviour: update bumps the transaction version, then updates entries in place. Void sets `voided_at`; restore clears it. Updating a voided transaction is 409 `voided`. A stale version is 409 `version_conflict` with `current` (the transaction with its entries). Idempotency is unchanged.

New `CONSTRAINTS` entries: `transactions_pkey` to invalid `transactionId`; `transactions_one_opening` to 409 `opening_exists`; `transactions_category_fkey` to invalid `categoryId`; `entries_account_id_fkey` to invalid `accountId`; the other trigger names to `invalid_request`. Deferred errors arrive at COMMIT, inside the existing catch.

Reads:
- `GET /api/accounts` adds `balance`.
- `GET /api/transactions?accountId=&includeVoided=1&limit=50&before=<cursor>` returns `{transactions:[{..., entries:[{lineNo, accountId, amount}]}], nextCursor}`. Order is `occurred_on`, `created_at`, `transaction_id`, all descending. The cursor is opaque and carries `created_at` as text. `accountId` matches either entry. Maximum limit 100.
- `GET /api/rate-hint?from=&to=` returns the latest pair in either direction, `{fromAmount, toAmount, occurredOn}`, or null (B3 adds `on` and `isReal`).
- BIGINT values return as numbers after a safe-integer check.

### Client and screens

- Memory: accounts with balances and categories stay in session data; the open list's pages are held only while that screen is open; nothing of this is stored on the device. The only things the device keeps are in the B5 section: what the expense form needs, and expenses still to be sent.
- Refresh: after every successful save, reload accounts and the first page of the open list (command responses carry no balances). The return-to-app refresh covers the other person's changes. An open form learns of a change only at save: it shows "Changed on another device." with Load Latest, and the person saves again. If the record was deleted, only Cancel is left.
- Accounts show their balance in their own currency; no baht total on Accounts; net worth is on Overview (B4). Account detail shows the person's own transactions, "Correct balance", and "Set opening balance" when none exists.
- Add account offers an optional opening amount and date, as a second command; if it fails the account remains and the detail screen offers it again.
- Add sheet: Expense, Income or Transfer, with a Refund switch on Expense. Entry currency starts as the person's default. If it equals the account's currency one amount field shows; otherwise an "Amount charged to account" field appears, prefilled from the hint and marked as an estimate until confirmed; a non-baht account adds a "Value in baht" field.
- Delete asks first (B7: "Delete this expense?" by kind, a red Delete and Cancel) and then shows an Undo toast, plus a "Show deleted" filter with Restore (`show=deleted`). A deleted transfer is listed for both people; the receiver sees it read-only, with no Restore. `show=estimates` lists estimates to confirm, for the sender only.

### Test plan by risk

- SQL: each `check_transaction` rule is refused at commit; a category of the wrong kind is refused; an entry change without a parent bump is refused; the API role cannot DELETE; balance equals the entry sum after create, edit, account change, void and restore.
- API: the same request twice creates one transaction; a stale version returns `current`; a second opening returns `opening_exists`; an adjustment lands exactly on its target; JPY has no decimals; a baht card used in yen moves the balance by the account amount only; cross-currency and same-currency transfers; paging is stable across equal dates; the hint works in both directions; audit rows are written for both tables.
- Browser, one journey: opening balance, expense, foreign expense, transfer and void with Undo, checking balances after each.

Build order: V2 and its SQL tests; balances in the accounts read; create and list; update, void and restore; transfer and adjustment; rate hint; screens.

## B3 build design

Archie's design, built by Byte. On DEV since 27 December 2026. Release order: database, then API, then website. V1 and V2 are not edited; everything is additive. **[R]** marks design recommendations. The screen spec (Echo) has the wording, English and Thai.

### `V3__rates.sql`

- Same owner-role guard as before; `SET LOCAL lock_timeout = '5s'`, so replacing a view never waits behind a reader: after five seconds the whole run is given up, changes nothing and can be repeated.
- `app.fx_rates`: `rate_id` (uuid PK `fx_rates_pkey`, made by the client), `currency` (FK to `currencies`, `fx_rates_currency_check` `<> 'THB'`), `rate_on` (date, `>= '2000-01-01'`), `currency_amount` (bigint, 1 to 999999999999), `baht_amount` (bigint, whole baht in satang: 100 to 999999999900 and `% 100 = 0`, `fx_rates_baht_amount_check`), `removed_at`, `version`, times and `created_by`, `updated_by`.
  - A rate is two whole amounts of one value: 1,000 JPY = 235 THB is `1000` and `23500`. No decimal rate is stored.
  - Unique index `fx_rates_live_key` on `(currency, rate_on) WHERE removed_at IS NULL`. `guard_update('rate_id','currency','rate_on','created_at','created_by')`; a wrong currency or date is removed and added again. `write_audit('rate_id')`.
  - Rates are shared: read for any person; insert and update for any writer, so a super user view refuses writes; no DELETE. Column grants limit what the API role can change.
- `app.rate_pairs` gains a last column `is_real`: true for what was exchanged (entry to account currency, the two lines of a transfer) when the transaction is not an estimate; false for an estimate and for the baht value of an entry in a non-baht account. Confirming an estimate makes its pair real.
- `app.account_values` (`security_invoker`): `account_id`, `balance`, `baht_value`, `rate_on`, one row per own account. THB account: the balance, no date. Other: the latest live rate, `round(balance * baht_amount / currency_amount)` half away from zero (so debt rounds as credit does); null without a rate or above 9007199254740991.
- Rates are never created from transactions, and no transaction refers to a rate, so changing a rate changes none.

### API

- `GET /api/rates`: live rates by currency, newest first, no paging; allowed with `as`. `GET /api/accounts` adds `bahtValue` and `rateOn` per own account and `estimateCount` at the top. `GET /api/rate-hint` takes optional `on=YYYY-MM-DD`: the latest real pair on or before it, else the latest other with `isReal: false`. `show=estimates` lists the person's own live estimates.
- Commands: `rate.create`, `rate.update`, `rate.remove`, `rate.restore` (amounts only on update; removal is undone by restore) and `transaction.confirm` (`{transactionId, confirmed}`, versioned, resends no amount, takes no account lock; the receiver of a transfer gets 403 `not_yours`; a voided transaction 409 `voided`; `confirmed: false` sets the mark again for Undo and is refused with 400 `invalid_request` on `isEstimate` where nothing was exchanged).
- Refusals: 409 `rate_removed` (with `current`) on updating a removed rate; 409 `rate_exists` (field `rateOn`) for a second live rate on a date; 400 `invalid_request` for THB or unknown currency, a date before 2000 or after the server's UTC date plus one day, an amount outside its limits or a baht amount that is not whole baht, or a used `rateId`; 404 `not_found`; 409 `version_conflict` with `current` (which may show the other person's correction).

### Order of rules for a suggested amount

B8 replaced this order and removed estimates from the website; see the B8 section. What follows is B3 to B7.

All amounts are whole smallest units; one rounding, half away from zero, at the end; the website converts, the API never does. For an entry dated D needing an amount in another currency:
1. Editing: the transaction's own stored pair.
2. A stored rate dated D or up to 7 days before (`FRESH_DAYS` in `apps/pwa/src/rates.ts`); for a pair without baht both rates must be that fresh.
3. Otherwise the newer of the latest stored rate on or before D and the person's latest real own pair (the real pair on the same date).
4. Otherwise an own pair that is not real; otherwise the field stays empty.
From B7, before these rules: when one of the nine currencies is involved and no live rate of exactly that day is loaded, the website asks `POST /api/rates/find` and the rules then run on what it stored. After 5 seconds or a failure the rules run as before.
A suggestion that rounds to 0 is left empty. Currency to baht goes straight to whole baht in one step; between two currencies through baht without rounding the baht in between. A prefilled account amount is marked as an estimate wherever the existing rule allows it. An old rate is marked old.

### Screens

- Rates: reached from Settings; one shared list by currency with the latest rate and date; add, correct, remove with Undo; a second rate for the same currency and date replaces the first after saying so. A rate more than 20% from the nearest one is warned about, never blocked. B7: an online rate says "Bank of Thailand" on the list, and one note says which currencies come online. A missing or old rate can also be added inside the entry form. No rates screen in a super view.
- Accounts: an own non-baht account shows its baht value on its detail screen with the rate and its date, or says there is no rate; no total.
- Estimates (up to B7; the B8 website has no Estimates screen, mark, count or filter): a count and the list of own live estimates, opened from Transactions; Confirm accepts the amount in one step, or the entry opens to type the real amount; Undo restores the mark. A received transfer is never listed.
- THB without decimals everywhere (see the owner decision). Each amount is rounded once from its exact value, never from rounded parts. Exact satang show only in the field, its Save button and Correct Balance.
- Privacy: until B6 the rates list held only what a person typed as a rate; from B7 it also holds what the Bank of Thailand published, which is public and the same for everybody, and never an amount or a person; `estimateCount`, `bahtValue` and `rateOn` come from the person's own rows only; the website offers no "save my last pair as a rate". If `/api/rates` fails, entry still works with the own-pair hint.

### Compatibility and tests

- V3 with the old API and website changes nothing they use. New API with the old website only adds fields. New website with the old API is not supported (`/api/rates` would answer 404).
- Tests: V1 to V3 apply from empty and on V2 data; the live-date rule, limits, immutable currency and date, no DELETE, super-view refusal and audit rows; `account_values` for THB, rated, removed-rate, no-rate and negative balances; transactions and entries unchanged after any rate change; API and browser tests for the commands, the order of rules and the estimates list.

## B4 build design

Archie's design, built by Byte; Echo's spec has the wording, English and Thai. On DEV since 27 December 2026; release order: database, then API, then website. V1 to V3 are not edited; everything is additive. **[R]** marks recommendations; those that change what people see were told to the owner without objection (see the decision above).

### `V4__budgets_and_icons.sql`

- Same owner-role guard; `SET LOCAL lock_timeout = '5s'` (adding a column needs a short lock on `categories`): if the lock is not free the whole migration is given up and can be repeated.
- `app.budgets`: `budget_id` (uuid PK `budgets_pkey`), `owner_user_id`, `category_id`, `category_kind` (generated `'expense'`), `starts_on` (first day of a month, `>= '2000-01-01'`, `budgets_starts_on_check`), `amount` (null, or whole baht in satang 100 to 999999999900, `budgets_amount_check`), `version`, times.
  - FK `(category_id, category_kind)` to categories, so an income category cannot have a budget. Unique `budgets_month_key (owner_user_id, category_id, starts_on)`. `guard_update` leaves only the amount changeable; `write_audit('budget_id')`.
  - Row security: read `owner_user_id = app.person()` (the viewed person's in a super view); insert and update `owner_user_id = app.writer()`, which is null in a view and has no super exception, so nobody sets another person's budget. No DELETE.
- `app.categories.icon text NOT NULL DEFAULT ''`, checked for form only (`categories_icon_check`, `^([a-z][a-z0-9-]{0,31})?$`); the exact list is in the API (`services/api/icons.ts`, 40 names), so a new icon needs no migration. Empty means none chosen and shows a neutral icon.
- Starting categories get their icon in one statement: a category with `created_by IS NULL`, its V1 kind and sort order, and both V1 names unchanged gets the icon and version + 1 (so on a fresh database they are at version 2). A renamed one gets none. A person editing at that moment, or holding the old version, gets one `version_conflict` with `current` and loads the latest.

### Rules

- **Budget rows [R]:** a row applies from its month until the next row of that category. Setting a month changes the row that starts exactly there (`budget.update`), else adds one (`budget.create`); later rows stay and take over from their own month, earlier months are untouched, an earlier month can be set the same way. Ending a budget sets a null amount from that month. No carry-over, no overall budget; the total is the sum of categories.
- **Spending:** for a person and a month by `occurred_on`: expenses minus refunds, baht amounts frozen at entry, own, not voided, estimates included. Not counted: openings, corrections, transfers (also to or from the partner), income. A refund counts in the month of its own date; a category can go below zero. A category with spending and no budget is listed so the total is complete. `estimateCount` says how many estimates the month includes.
- **Net worth:** from `account_values`. Every own account counts, archived ones too. A baht account counts its exact balance, debt negative. A foreign account with balance zero counts 0; with a balance and no rate (or too large a value) it is named in `withoutRate` and left out. `rateOn` is the oldest rate date used. A rate dated tomorrow counts at once. The total is the exact sum rounded once; null if too large. No household total.
- **Months:** the device says which month is "now" and sends it; the API only checks the range (`2000-01` to twelve months after the server's UTC date plus one day) and never decides the current month.
- **Icons:** categories stay shared master data; both people may set or change an icon; a super view refuses it. `icon` is optional in both category commands: left out, the stored icon stays; `""` clears it.

### API

- `GET /api/budget?month=YYYY-MM` (also with `as`): `{month, categories:[{categoryId, budget, budgetId, version, from, until, spent, count}], totals:{budget, spent}, estimateCount}`; `budgetId` and `version` only when a row starts exactly in that month.
- `GET /api/accounts` adds `netWorth: {total, rateOn, withoutRate: [accountId]}`. `GET /api/categories` adds `icon`. `GET /api/transactions` takes `categoryId` and `month` together (also with `as`) and returns exactly what the budget figure adds up for that category and month; one without the other, or with `show` or `accountId`, is 400.
- Commands: `budget.create` (`{budgetId, categoryId, month, amount}`), `budget.update` (`{budgetId, amount}`, versioned), and optional `icon` on `category.create` and `category.update`. The owner is always the signed-in person.
- Refusals: 409 `budget_exists` (field `month`); 400 `invalid_request` for an unknown or income category, a malformed or out-of-range month, an amount that is not whole baht, a used `budgetId` or an icon not in the list; 404 `not_found` for an unknown or the other person's budget; 409 `version_conflict` with `current`.

### Screens (words as on the screens)

- **Overview** (first tab; B12 replaced the budget cards below with the month breakdown, see the B12 section; the budget text that follows applies only to a build with budgets on): "Net Worth" card with its note and the oldest rate date, naming accounts "Not included" with an "Add {currency} Rate" button each; the month's summary card, one link to Budgets ("Budgets for {month}"), or "Set Budgets" when none exist; "Over or Close to Budget" (at most three); the "Estimates to Confirm" row when there are any. Each card fails by itself with Try Again; with no account only "Add an account to start."
- **Budgets:** month switcher (device month first; 24 months back to 12 ahead), summary card with "Left" or "Over", a bar, "{spent} of {budget} spent" and "{amount} more without a budget"; groups "With a Budget" and "Without a Budget"; "Includes {count} estimates". A category row opens its own month screen: budget and its "from" and "until" months, "Set Budget" or "Edit Budget", "End Budget from {month}" with Undo, and the transactions behind the figure.
- **Setting budgets:** one sheet for several categories ("Set Budgets" and "Edit Budgets"), "Applies from {month} until you change it. Earlier months stay the same.", "Leave empty for no budget.", whole baht only, one command per changed category, a partly saved sheet reports what went through. Budgets in a past month are allowed.
- **Icons:** a tile (32 px, up to 44 with larger text) wherever a category is named: transaction rows, the entry form's choices, Categories, Budgets, Overview; neutral icons for transfer, opening balance and correction. The category form offers all 40 in five groups, one radio group; a chosen icon can be changed there but not cleared; one colour for all, so colour carries no meaning. The drawings are Lucide 1.96.0 (ISC licence) with some from Feather (MIT); both licence texts are published with the website (`apps/pwa/pwa/licences.txt`).
- **Super view:** the other person's Overview, Accounts and Transactions, their Budgets and category screens, read only: no Set, Edit or End, no Add Rate, no estimates row.
- Rounding: each amount once from its exact value; "left" in a row is the budget minus the shown spending; the summary uses the exact total and may differ by a baht from the rows.
- Not yet tried on a real iPhone: the keypad on the first budget field, the month list, VoiceOver on the icon grid.

### Compatibility and tests

- V4 with the old API and website: the old API names its columns, so the new column is invisible; its category updates keep a stored icon; starting categories moving to version 2 cause one `version_conflict` on an open screen. New API with the old website only adds fields. New website with the old API is not supported.
- Tests: V1 to V4 apply from empty and on V3 data; budget policies, limits, income category refused, super-view refusal, audit rows; icon list in the API equals the website's (a unit test); month figures and net worth examples; transactions behind a figure equal the budget figure; browser tests for Overview, setting, ending and undoing budgets, and icons.

## B5 build design

Archie's design, built by Byte; Echo's spec has the wording. Only the website changes: no migration and no API change, because request ids are kept for good, a repeated id with the same body returns the first result, a changed body answers 409 `request_id_reused`, a refused command leaves no row, and the transaction id is made on the device and is the table's key, so one expense can never be saved twice. On DEV since 27 December 2026; the release was the website alone.

### What the device keeps

IndexedDB database `mw-wallet`, version 1, in the app's own origin, written through one wrapper (`device.ts`) so a write counts only when the browser has confirmed it. No encryption: the key would lie in the same storage, and the phone already encrypts app storage. Until B13 nothing else was kept. From B14 the form record may also hold one saved copy of the last figures (see the B14 section); still no budgets, estimates, loan figures, the other person's data, email or tokens.

| Store | Holds |
| --- | --- |
| `form` (one person's at a time) | Default currency and language; own open accounts (id, name, type, currency, last use); live expense categories (names, icon, order, recent count); currencies; live rates; up to 20 last exchange pairs the form fetched while online; the time saved |
| `waiting` (one record per expense) | Transaction id (made on the device, never changes); whose it is; the request id every try uses; the exact `transaction.create` data; names for showing it; state; the last refusal (code, field); order and time typed |

When it is removed:

| Event | Form data | Waiting expenses |
| --- | --- | --- |
| Each successful online load | Replaced | — |
| The server saves an expense | — | That one removed |
| The person deletes one (Undo is offered) | — | That one removed |
| Sign-out, after the question | Removed | Removed |
| Sign-in ended | Removed | Kept for that person |
| Access withdrawn | Removed | Kept; the screen says how many and offers Sign Out, which asks first |
| Another person signs in | The earlier person's removed | The earlier person's kept, never shown, never sent as anyone else |

There is no time limit. Records carry `schema: 1`; one written by a newer version is neither shown nor sent nor lost, and the app says an update is needed.

### States of a waiting expense

| State | Meaning | Edit and delete |
| --- | --- | --- |
| `waiting` | No try has started | Free; the request id stays |
| `maybe` ("Checking if this was sent") | A try has started and no clear answer is known | Locked until the outcome is known |
| `refused` | The server said no; nothing was saved | Free; an edit takes a new request id and returns it to `waiting` |

`maybe` is written and confirmed before the request leaves, and never goes back to `waiting`: only a clear answer ends it. A refusal of a `maybe` entry proves the earlier try was not saved, because a saved one answers the repeat with the stored result first. Every change of state reads the state first and stops if it is not the one expected, so two tabs cannot both win.

### When and how sending happens

Only while the app is open: iOS gives web apps no background sending. A run follows every successful load of the app's data (after sign-in, when the connection returns, on return to the app, after a save), the 30 second retry while expenses wait, and "Send Now". It takes the Web Lock `mw-wallet-send` where the browser has one, so one tab sends at a time, and sends one expense at a time in the order typed, with the stored request id. An entry open in a tab is not sent from that tab.

| Answer | Result |
| --- | --- |
| 200, new or repeated | Entry removed; lists updated |
| 400, 404, 409, 413, 415 | `refused` with the reason; the next entry goes on |
| 401 | Run stops; sign-in ended; entries stay |
| 403 `not_allowed` | Run stops; entries stay |
| No answer, timeout, 408, 429, 5xx, other 403 | Run stops; entry stays `maybe`; next try not before 30 seconds (Send Now at once) |

A crash anywhere is safe: before the `maybe` write nothing was sent; after it the repeat returns the stored result. The date is the device's local date when typed and is sent as it is: a clock more than a day ahead is refused on `occurredOn` ("check the date"); an archived account or category is accepted, as elsewhere.

### Starting without a connection

The service worker already serves the app. Firebase restores the sign-in from the device. With form data on the device, the app opens the expense form, and says so, when the browser reports no connection, when the sign-in has not answered within 5 seconds, or when loading fails without an answer; a device that needs more than 2 seconds to read its form data opens the form when it has it. Until B13 every other screen said it needed a connection; from B14 a fresh saved copy shows the last figures instead (see the B14 section). Without form data the outage screen stays.

Why: before this, the app waited for the sign-in to check the token over the network. Measured in browsers with the network refused or hanging: before, the outage screen came after about 2 seconds when refused, 20 to 62 seconds when hanging, and an iPhone-like browser was still "Connecting" after 200 seconds; after, the form is offered after 0.1 to 1.2 seconds offline and about 5.5 seconds when requests hang. Real iPhones are not measured.

### Choices told to the owner without objection

- B5 decision, changed by B6 (income is offline too, owner, 27 December 2026): only adding an expense was offline: no income, transfer, edit of a saved entry, rate, budget or master data.
- Unsent expenses stay when the sign-in has ended or access was withdrawn; the app never deletes them by itself.
- Signing out with unsent expenses names how many and offers "Delete and Sign Out" or Cancel. When connected, a send is tried first, for at most 8 seconds. Signing out itself waits at most 8 seconds before saying it failed.
- Another person on the device never sees the earlier person's expenses; they wait hidden until that person signs in again.
- Sending only while the app is open, said once on the Waiting to Send list ("Not in your figures yet. Sent while the app is open and online.").
- Back from a changed form asks first.

### Screens

A "Waiting to Send" group on Transactions with a count and each entry's state (waiting, "Sending", "Checking if this was sent", or not accepted with the reason); "Send Now"; "1 expense was not accepted" with "Check"; figure screens say "{count} expenses waiting to send are not included"; an offline note in the top bar and "You're Offline" on screens that need a connection; saving offline says "Saved on this device. Waiting to send."; with no answer online "No reply yet. {amount} is kept on this device."; the update card says waiting expenses are kept. The super view shows none of this.

### Limits

- Not tried on a real iPhone or iPad: opening signed in with flight mode on, an expense surviving a closed app and a restart, one send after the connection returns, after more than an hour (expired token) and a week, nothing sent while the app is closed.
- An expense saved online is on the device only after 8 seconds without an answer: closing the app while Save still turns may lose it, so wait for the message.
- When a network is there but does not answer at the start, the app stays offline until Google's sign-in script answers or fails; closing and reopening the app starts it again.
- A private window keeps storage only until it closes and the app cannot tell; the system can clear storage (Safari after seven days without a visit, except for an app on the Home Screen; the app asks for persistent storage). Cleared storage also removes the sign-in.
- A rollback to a website without B5 never opens the database: waiting expenses stay on the devices, unseen and unsent, until B5 or later is back.
- Access withdrawn cannot be noticed offline.
- Installed app and Safari have separate storage on iOS, so each has its own list; nothing can be sent twice.

### Tests

Unit: every state move and forbidden move, compare-and-set, each answer of the table, the same request id on every try, another person's records never sent, exactly the fields listed in the form data, removal on each event. API (unchanged behaviour, pinned): repeat saves once, changed body refused, refused leaves no row, same transaction id under a new request id refused, a date 30 days back accepted and two days ahead refused. Browser (Chromium and WebKit): offline start, keep and send, kill before and after the request left, lost reply, online save with no answer, two tabs, refusal, edit and delete, sign-out question, sign-in ended, another person, access withdrawn, storage unavailable, clock and zone, update with entries waiting.

## B6 build design

Batch B6 (27 December 2026). Online: on DEV since 28 December 2026 (V5, API and website). Sources: the design and Echo's screen page of the batch; where they differed from the code, the code is described here. [R] marks what the owner has not expressly confirmed.

### Owner decisions, 27 December 2026

- Two wide buttons, Expense and Income, in a row above the tabs Overview, Transactions and More. On a wide browser they stand at the top of the sidebar.
- Income works without a connection.
- While in the other person's app the super user keeps their own language (B11: they may switch what they see there; see the B11 section).
- Opening the other person's app asks every time, and never remembers, whether it is read only or full control.
- A change made in full control is shown in the history of transactions only; nothing is added to the other person's Settings.
- The note may have several lines; the merchant is on expenses only and its names stay on the device until sign-out; no wide Save on any form; the shared order of the categories applies until a person sorts.

### `V5__defaults_merchants_order.sql`

Additive, run by the owner role, with a lock limit of 5 seconds; it fails whole and can be repeated.

- `users.default_account_id`: foreign key `(user_id, default_account_id)` to `accounts (owner_user_id, account_id)`, so it is always the person's own account. The API role may update only this column.
- `transactions.merchant`: trimmed text of 1 to 60 characters, only on transactions that have a category kind.
- `category_orders`: key `(owner_user_id, kind)`, `category_ids uuid[]` up to 500, `version`; row security like budgets (read own through `app.person()`, write own through `app.writer()`); no DELETE.
- `budgets.updated_by`: who set the amount last; empty for rows from before.
- `audit_log.for_user_id` and the function `app.write_audit()` that writes it.
- `app.acting_for()`, and new bodies for `app.person()`, `app.writer()` and `app.super_writer()`. All three are the same as before when `app.act_user_id` is not set, so the API and website now online behave as they did.

### Default account, merchants, note, order of the categories

- **Default account:** `settings.update` with `defaultAccountId`; null clears it; left out leaves it. It is refused (400 `invalid_request`, field `defaultAccountId`) when the account is not the person's own, unknown or archived. `/api/session` gives `user.defaultAccountId`, null while that account is archived. It preselects the account of a new expense, an income and the "from" of a transfer; with none, the last account used [R].
- **Merchants:** a text on the transaction (1 to 60 characters, trimmed), expenses only. The list is derived from the person's own transactions; there is no merchants table and no screen to rename or merge them. `GET /api/merchants` gives up to 300 names with counts over 12 months. `transaction.update` with `merchant`: left out leaves it, null clears it.
- **Note:** line breaks are allowed (CR LF becomes LF, three breaks become two, trailing spaces go), still 200 characters; lists show the first line only.
- **Order of the categories:** `categoryOrder.set` with `kind` and the whole list of ids; the last write wins; the answer holds `kind`, `categoryIds`, `version`. `/api/categories` adds `order: {expense, income}`. Archived or unknown ids are skipped when read; categories not in the list come after it. It replaces "most used in 90 days" on the form (the API still sends `recentCount`). Until a person sorts, the shared starting order applies.
- New refusals are 400 `invalid_request` on `defaultAccountId`, `merchant`, `note`, `categoryIds` and `kind`.

### Screens

- Bar above the tabs: Expense and Income, both always reachable, not hidden on scrolling; a phone sideways uses one row. In read only the row holds Exit instead. (B6 had a "Manage <name>'s Accounts" screen without the row; B7 removed it.) Budgets and estimates opened from Overview keep that tab; Accounts and Settings are always under More. More is the third tab: Budgets, Accounts, Transfer, Settings and, for the super user, the other person's app. From 1051 px there is no More; those screens are in the sidebar.
- Forms have no Expense or Income switch and no wide Save; Save is in the bar. Order: amount, category, merchant, account, date, note, Delete.
- Category: the first five of the person's order, then "More", which opens a sheet with all the others. Cancel or Back closes only the sheet.
- Merchant: its own sheet with often-used names for the category, a field, and "Add" for a new name; works offline from the list kept on the device.
- Categories: Edit turns the list into a sorting list; drag by the handle, or the handle as a button with Move to Top, Up, Down, Bottom; a line under the fifth place says what the form shows; no Edit offline.
- Accounts: a "Default Account" row (hidden with one open account); the list marks the default. B8 moved the row into the account's own screen.
- The other person: "Open <name>'s Wallet", then an action sheet "Read Only" or "Full Control" or Cancel. Read only shows a black strip "Viewing <name>, read only" and Exit in place of the two buttons. Full control shows a yellow strip "Full control: <name>" with Exit, a yellow band "For <name>, in their records" on every form, and the name at the start of every message. The wording of the screens is in Echo's page.
- Double tap: for half a second, a second tap close to the first does nothing in a sheet or question that has just opened, so it neither takes the focus from Amount nor chooses anything.

### Acting for another person

This replaces the rule that nobody can write for another person (B1 to B5). Owner decision, 27 December 2026.

- **Who:** only a super user who is active, for another active person, never for themselves, never during a view.
- **How a request is marked:** `POST /api/commands?for=<userId>`. `for` is the only query a command takes, once, and never together with `as`. A normal user, oneself, an unknown or inactive person, two values: 404 `not_found` (an unknown query: 400 `invalid_request`), checked before any database work. Reads in full control use `as`.
- **In the database:** the transaction is read-write with `app.user_id` the real actor and `app.act_user_id` the person acted for. `app.acting_for()` returns that person only if the actor is an active super user, the person is active and not the actor, and no view id is set; `app.person()` and `app.writer()` then return that person, otherwise nobody. Every write policy already goes through `app.writer()`, so no policy changed. `app.super_writer()` is false there. Without `app.act_user_id`, nothing changed.
- **Audit:** `user_id` is the real actor and `for_user_id` the person acted for, written by the same trigger for every table. `created_by` and `updated_by` on records are the real actor, the owner is the person acted for.
- **Request ids and replays:** the actor's id is part of the payload hash, so the same id sent by the other person answers 409 `request_id_reused`, never the stored result. Hashes of ordinary requests are unchanged.
- **Included:** transactions (add, change, delete, restore, confirm an estimate), budgets, the person's accounts, default account and default currency, category order; shared lists (categories, rates) are sent with `for` too, so there is one path, and they stay shared. A transfer takes money only out of the acted-for person's accounts and may arrive in the super user's.
- **Excluded:** `language` (refused with `for`), sign-in, sign-out, roles, `account.create` with `ownerUserId`, a transfer the person only received, and their unsent expenses.
- **Role withdrawn:** the database checks on every statement, so a change in progress fails whole; the API answers 404 and the website leaves the other person's app and says so. After a save without an answer the website says the entry may have been saved.
- **Conflicts:** versions as for anyone; the second to save gets 409 `version_conflict` with `current`.
- **The mark:** `GET /api/transactions` rows carry `enteredBy` (`created_by` when not the owner) and `changedBy` (`updated_by` when not the owner), only on the owner's own rows, so a received transfer has neither. A later change by the owner clears `changedBy`; `enteredBy` stays. A deleted entry in the Deleted list reads "Deleted by <name>". In the code `/api/budget` rows also carry `changedBy` (from `budgets.updated_by`), and the budget form and category screen show the same line, which goes beyond the design that named transactions only. Accounts, default account, default currency and category order carry no mark on screen; their changes are in the audit log, which no screen shows.
- **Read only:** `GET /api/session?as=<id>` is new and answers only `viewing`, `user` (id, name, default currency, default account) and `currencies`; not the email, language, role, people or viewers. `/api/merchants` and `/api/rate-hint` now accept `as`; `/api/other-accounts` does not. An `as` read runs read-only and nothing is written. No audit row is written for a view.
- **Nothing is kept on the device:** the other person's data is in memory only, in a state of its own that has no access to the device store and no `send` in read only. Reload, sign-out and offline mode end it and the app opens as oneself. Without a connection nothing can be saved for the other person; the Expense and Income buttons answer with a message. One's own waiting expenses are sent as oneself, never with `for`.
- **Manage:** the owner decided on 28 December 2026 to remove "Manage <name>'s Accounts" from the website (B7). The API's `ownerUserId` path stays.

### Offline in B6

- Schema stays 1 with optional new parts. The form record also keeps the default account, the merchant names and the category order, and the income categories and their order. Income is queued, sent and refused like an expense. A B6 website with the B5 API is not supported.

### Release order and way back

V5, then the API, then the website. Going back to the B5 API with V5 in place loses full control and the new fields only; the website now online never sets `for`.

### Tests

Database as the API role: writes for the target and refusals for a normal, inactive or self actor, with a view id, and the audit pair; API: each included operation with `for`, the refusals, replays, `enteredBy` and `changedBy`; unit and browser as in the batch's test plan. Results are in the change note.

## B7 build design

Batch B7 (28 December 2026). Online on DEV since 28 December 2026 (V6, API and website); the owner approved V6 and its column the same day. Source: the batch design; where it differs from the code, the code is described.

### Owner decisions, 28 December 2026

- Rates come online for the transaction's day instead of being typed. KRW, TWD and VND are optional and stay typed by hand.
- "Manage <name>'s Accounts" is removed from the website.
- Windows close with an animation; Categories sits directly under More; the transaction list shows the merchant first and no note; every deletion asks first.
- Test locally only what changed; GitHub runs the full check. Later the same day: without the browser tests when nothing changed that they use ([AGENTS](../AGENTS.md#checks)).

### `V6__online_rates.sql`

One column, `fx_rates.source`, empty or `bot` (check `fx_rates_source_check`); empty means a person typed it. The API role may insert and update it. Owner-role guard and a 5 second lock limit as in V5; fails whole and can be repeated. Existing rows stay empty, so nothing about them changes.

### Rates from the Bank of Thailand

- **Source:** `https://api.frankfurter.dev/v2/providers/bot/rates` (no key), asked for one currency and one day. The answer is the last published day up to the day asked. Only the API asks; only a currency and a day leave the service, with no person, amount or identifying header. The website's security policy is unchanged.
- **Nine currencies:** USD, EUR, GBP, JPY, SGD, HKD, CNY, AUD, MYR.
- **`POST /api/rates/find`** with `{currencies: [1 to 9 distinct], on}` answers `{rates, failed}`. It writes (rates are shared), so it is for the person themselves: no `as`, no `for`.
  - A live rate of exactly that day, typed or online, is returned with no call.
  - Otherwise the source is asked and the published day's rate is stored unless that day already has a live one. A typed rate always wins and is never overwritten. An online rate that somebody removed is not added again for that day.
  - The answer is checked: one row, the right currency and baht, a day not after the one asked and at most 14 days before it, a finite rate above zero, at most 16 KiB read. Anything else is `failed`, not an error, and logged by kind only.
  - Stored as two whole amounts: 10^n units of the currency, n the smallest giving 10,000 baht or more, baht rounded half up (33.927 gives 1,000 USD and 33,927 THB). The decimal text is used, not floats.
  - 4 seconds per call, calls in parallel, never inside a database transaction. What was asked is remembered in memory (older than 5 days until restart, later ones one hour; at most 1,000).
- `rate.update` by a person clears `source`. The source is passed in at start (`rateSource`); tests never call the real one, and a test setting uses synthetic rates.
- **Website:**
  - An entry form with a foreign currency asks once per currency and day, when no live rate of exactly that day is loaded; until it answers the amount is "not known yet", after 5 seconds or a failure the rules go on as before. What a person typed is never overwritten by a late answer. The rules of the order stay and the result is an estimate until confirmed.
  - Offline: the rates on the device, no ask.
  - On opening online, once a day per device session, rates of today are asked for the own accounts in the nine currencies and the accounts reloaded if something was new, so net worth is current. It never holds up the start or shows an error, and never runs in read only (in full control only from the form).
  - Exchange Rates names an online rate "Bank of Thailand"; one note says the nine come through Frankfurter and the others are typed; add, correct and remove stay. The form says the source under the amount.

### Other changes

- **Categories** is a row in More after Accounts (the sidebar after Accounts), not in Settings, also in the other person's app; offline it cannot be tapped. Settings keeps Exchange Rates.
- **Transaction list:** with a merchant the merchant is the title and the category is first in the small line; without one, as before. No note in any list (Transactions, an account, a budget category, estimates, deleted, waiting, the other person's app); the note shows when the item is opened.
- **Every deletion asks first,** for each kind, an opening balance, a correction and an entry waiting on the device: "Delete this expense?" by kind, a red Delete and Cancel; Undo stays. A transfer shared with the other person keeps its own words. Not in scope: rates, budgets, merchants.
- **Windows close the way they came** (about 0.25 s, at once with reduced motion); nothing waits for it.
- **Manage removed:** the row, screen and address (`#manage` leads to Settings). The server part (`account.create` with `ownerUserId`, `/api/other-accounts` for a super user) stays, because full control and B6 use it.

### Release order, way back, tests

V6, then the API, then the website. The B6 API and website run on V6 unchanged (tested). Going back to the B6 API leaves the column unused; online rates already stored stay as rates. V6 is never undone.

Tests: V6 on empty and on V5 data; a typed rate wins; a removed one stays away; weekend days; two requests at once; failed, wrong and late answers; the nine and not the three; the conversions; form suggestion, fallback and no overwrite; net worth after opening. Results are in the change note.

## B8 build design

Batch B8 (28 December 2026). Online on DEV since 28 December 2026 (API and website; the database stays at V6). **No migration is needed**: nothing needs V7 and no column is dropped or changed. The B7 website keeps working on the B8 API.

### Owner decisions, 28 December 2026

- No more estimates in the website. A rate found online, or typed, is used; an amount is fixed when the entry is saved.
- A net worth page behind the Net Worth card, and the default account's balance on the card.
- The default account is set inside the account, not on the Accounts list.
- The app logo is shown in the top bar, as in the loan app.
- Loan profit in net worth, read from the loan app (below). The other person's app, read only and full control, includes that person's own loan profit, as for any user.

### No estimates in the website

- The website drops the estimate switch, marks, count, filter and the Estimates screen, and always sends `isEstimate: false`.
- The API keeps every estimate part unchanged for the live B7 website: `transactions.is_estimate`, `transaction.confirm`, `estimateCount`, `show=estimates`, `rate_pairs.is_real`. Old rows keep their amounts, flag and month figures; nothing reads the flag on screen. A waiting entry typed on B7 with the flag is sent as it is. The API can drop these once no B7 website is in use (not now).
- **New order for a suggested amount:** the entry's own amounts when editing; then the rate of the entry's day (online, or typed, which replaces the online one, as in B7); the person's last pair only when no rate can be had (KRW, TWD, VND without a typed rate, the rate service down, no connection and none on the device). The person can type another amount; that amount is kept. Offline the latest rate on the device is used. Nothing is recalculated afterwards.

### Net worth page and default account

- The Net Worth card opens a page with one row for each account, grouped as on Accounts: a baht account shows its balance; a foreign account with a rate shows balance, rate with its day and baht value; without a rate "No rate. Not included." (with Add Rate where a person can type one); a card or loan owed is negative; an archived account is listed only with a balance and counted; one row for the loan profit; a total from the exact amounts, rounded once, and a line saying so when the rounded rows do not add up. It is built from what the website holds; no API change.
- The card holds two figures and their names (owner, 28 December 2026): first the default account's balance in its own currency, large, green above zero, red below, in the text colour at zero; below it the net worth, smaller, in the text colour. No notes, no baht value and no buttons: those are on the page behind it. One word is the exception: "Incomplete" when an account has no rate or the loan profit cannot be loaded; "Loading" beside the net worth until the loan app has answered for the first time. The whole card leads to the page. No default, an archived one or a single open account: the net worth alone, as the large figure. When no account has a rate, or the sum is too large, the card says that instead of a number.
- **Default account:** a "Default Account" switch on the account's own screen, saved at once with `settings.update` (the person's version, with `for` in full control for the viewed person's version). Shown for an open account only when the person has more than one open account; shut offline; absent in read only (the list's mark stays) and where the database refuses it. The drop-down on Accounts is gone.
- **Logo:** `/icons/icon-192.png` in the top bar (32 px, 36 px from 1051 px), not a link, empty `alt`.

### Loan profit (`GET /api/loan-profit`)

- **Source:** the loan app's existing partner list (`/api/management/partners?limit=16`) on its DEV command service, the only one that has this page. That service also takes the loan app's changes, so the wallet API never sends it anything but this one fixed GET. The loan app is not changed. The GET goes with the person's own sign-in token and no `Origin` header, 4 seconds, no redirects, at most 65,536 bytes.
- **What is kept (B8; B10 adds a second figure, below):** the row whose login email is the person's own (exactly one row, compared trimmed and in lower case); `unsettled` = net profit earned minus completed settlements, worked out on the decimal texts and rounded once to satang. Nothing else is kept. The answer also holds other partners' data and other fields, which pass through the memory of one request and are dropped. Nothing is stored; the log holds an outcome word and a status, never an email, figure, token or body.
- **Answers:** `200 {status: "ok", unsettled}` (can be negative); `200 {status: "none"}` (for one's own figure the loan app answers 403 `access_denied`, or no or two matching rows, so not a loan partner); `200 {status: "off"}` (setting unset); `503 loan_unavailable` (timeout, failure, any other status or other 403, a 403 `access_denied` while viewing the other person, too long, wrong shape).
- **Other person's app:** `GET /api/loan-profit?as=<userId>` follows the same permission check as every viewed read. The row kept is the one matching the viewed person's email from the wallet's own user table, never the caller's and never an address from the request. The loan app still gets the caller's token. The answer carries `viewing`, no email.
- **Setting:** `LOAN_READ_ORIGIN`, set by Terraform (`loan_read_origin`, default none = off). In `dev` and in `prod` only the address of the loan app's command service of the same environment is accepted (`prod` since release 1.0.0); in a test only a loopback address. Anything else stops the API at start.
- **Website:** loaded after the first load and with each refresh, never delaying the opening. Total = accounts total plus `unsettled`, rounded once. While loading: the accounts total in grey (on the card "Loading" beside the name, since B14). On `loan_unavailable`: the accounts total labelled "Loan profit unavailable. Not included." with Try Again (on the card only "Incomplete", beside the name since B14); never shown as complete. `none` and `off`: no mention. Offline: net worth is not shown (the accounts part can come from the saved copy since B14) and nothing of loans is kept on the device.
- **Limits, told to the owner:** the call is a route the loan app made for its own screens; if its shape changes, the wallet says the loan profit is unavailable and never shows a wrong figure. A narrower route in the loan app returning only the caller's own figure is recommended (not decided). PROD reads the loan app's PROD from its first release (owner, 30 December 2026: "Include them now").

### Release order, way back, tests

The API first (with `loan_read_origin` set only at release, after GitHub's full check), then the website. The B7 website runs on the B8 API (tested); the B8 website needs the B8 API for the loan row only. Going back to B7 loses the page, the logo and the loan row; stored data is unchanged. Switch the loan read off by removing `loan_read_origin` from `app/dev.tfvars` and applying.

Tests: the form sends `isEstimate: false`; the order of suggestions and the fallback to the last pair; old estimates keep their figures; B7 requests on the B8 API; every row of the net worth page; the card line; the account's default row; the loan read against a loopback fake (positive, negative and many-decimal figures, `none`, each unavailable case, `off`, refused start with a wrong address, the viewed person's figure, no email or token in the log).

### CI

Since commit 33fff83 the browser tests ran as four parallel jobs (desktop Chromium, iPhone WebKit, upright and sideways iPad; B15 below splits them into six machines), each with its own throwaway database and only its browser. A full run went from about 30 to about 11 minutes (run 52217188655: 689 passed, 27 skipped).

## B9 build design

Batch B9 (28 December 2026): work that is done first and paid later, and an Income page. On DEV since 28 December 2026. Privacy: this repository is public, so these pages say only "work". The first work categories are data, entered into the DEV database at release by a private script outside Git, not by a migration.

### Owner decisions, 28 December 2026

- The batch as described below; PROD untouched.
- "Yes, add them" for the new table and the Work group of categories on DEV, after GitHub's full check.

### Work entry and its one transaction (`V7__work.sql`)

Additive; owner-role guard and a 5 second lock limit; fails whole and can be repeated.

- `categories.work` (boolean, default false): a work category is an income category with the mark (`categories_work_check`, `(category_id, work)` unique). It never changes (`guard_work`): archive and add again. No third kind, so `category_kind` and the B8 website, which knows two kinds, are untouched.
- `work_entries`: `work_id`, owner, `worked_on`, category (the mark is in the foreign key, so only a work category fits), account, `original_currency`, `original_amount` (as typed), `note`, `transaction_id`, `voided_at`, version, audit columns. The API cannot delete; row security as for budgets (own through `app.person()`, write through `app.writer()`).
- **One transaction, for life.** An entry has at most one transaction, with the entry's own id (`work_entries_transaction_check`). Paid means that transaction exists and is not deleted; nothing stores "paid". Unpaid work is in no balance, net worth, budget or Transactions list.
- **While paid, the transaction leads.** `follow_transaction` (after update on `transactions`) copies category, currency, amount and note to the entry, moves its version, and brings a restored transaction's entry back. A deferred `check_work` refuses any saved state where they disagree (`work_entries_agree`, `_deleted_paid`, `_income`, `_transaction_kept`). So the B8 API and website, which know nothing of work, cannot break it.

| Action | Work entry | Transaction |
| --- | --- | --- |
| Add, not paid | Row, no transaction | None |
| Add with "Already Paid" (one command) | Row with transaction | Income, same id, dated the work day |
| Mark as Paid | Gets the transaction | Created, dated the paid day; or the earlier one comes back with the new day, account and amounts |
| Mark as Not Paid, or Undo | Stays | Deleted, link kept |
| Change a paid entry | Updated | Updated in the same command |
| Delete work | Deleted | Deleted at the same moment; Undo brings both back |
| Delete the income on the B8 website | Becomes not paid | Deleted |

The link is kept on "not paid" (the brief said unlink): an unlinked deleted income could be restored from the Deleted list and paid twice. The Deleted list leaves out a deleted transaction whose entry is still there; deleted unpaid work comes back only through Undo.

### API

- Commands: `work.create` (`paid` makes both rows or neither), `work.update`, `work.pay`, `work.unpay`, `work.void`, `work.restore`; `category.create` takes optional `work`. All with `for` as elsewhere, idempotent, version-checked. Refusals: 404 `not_found` (also an account or category that is not the person's, or a category that is not a work category), 409 `version_conflict`, `voided`, `already_paid`, `not_paid`, 400 for a day after tomorrow or before 2000, and the four `work_entries_*` checks as 400 `data`.
- `GET /api/income?month=YYYY-MM` (also with `as`): `unpaid` (every unpaid entry of any month, newest first from B10, up to 500) and `paid` (income of that month by day, plain income included). `GET /api/categories` rows carry `work`. Transaction records also carry `workId`, `workedOn` and `workVersion`.
- Work uses the existing entry form; the income form offers income categories without the mark.

### Website

- **Four tabs:** Overview, Transactions, Income, More (sidebar the same). The second button above the tabs is "Work"; "+" on the Income page adds ordinary income.
- **Noon changeover:** for work only, the default day is the Bangkok day of twelve hours ago (`workDay()`, UTC minus 5 hours), so before noon it is still yesterday; the latest day that can be picked is the later of that and the local day. Expense and other income keep the calendar day. The paid day when marked later follows the same rule.
- **Income page:** "Not Paid Yet" in its own amber block with its total and a "Not Paid" label on each row; below, "Paid in <month>" with checks and its total and a month control. Never by colour alone. Totals in whole baht; entries without a rate are counted in one line.
- **Swipe:** a row swiped left shows "Paid" (88 px); a swipe past 60 % pays; it starts after 10 px sideways and mostly sideways, so scrolling never pays; reduced motion shows the action without sliding. Alternatives: the row opens the entry, which has "Mark as Paid" or "Mark as Not Paid". Mark as Paid and Not Paid are off without a connection. After paying, a message with Undo.
- **Categories:** three parts, Expense, Work, Income; the order of Work and Income is saved as one income list, work first. "More" in the work window only above six work categories.
- **Offline (schema 2):** a waiting work entry is stored with `schema: 2` and `operation: work.create`; the B9 website reads 1 and 2, and the B8 website counts a 2 as from a newer version and neither sends nor loses it. Expenses and income stay schema 1. Waiting income shows on Income and Transactions, waiting work only on Income, with its own row on Overview. Changing and deleting need a connection.
- **The other person:** read only shows the page without swipe or buttons; full control acts for the other person with `for`.
- Five new icons are in the code lists; the database needs nothing for them.

### Release order and way back

V7, then the B9 API, then the B9 website, then the work categories by the private script (so the B8 website never meets a category icon it does not know). The B8 website works on the B9 API (work categories show among income, unpaid work is not shown). The B8 API works on V7: one case fails with a general error instead of a clear refusal, giving a paid work income a category that is not a work category. V7 stays; no way back removes it.

### Tests

Database: category and entry rules, row security, each row of the table above consistent and a forced disagreement refused, B8-style changes of a linked transaction followed, unpaid work in no balance. API: each command and refusal, replay, `for`, `/api/income`, the Deleted rule, B8 requests unchanged. Browser: unpaid work on Income only, mark paid and Undo, swipe and scroll, "Already Paid", four tabs, three category parts, offline waiting, read only and full control; unit tests for `workDay` before and after noon. Results are in the change note.

## B10 build design

Batch B10 (28 December 2026). On DEV since 28 December 2026; no migration (V7 is live and immutable). Privacy: this repository is public, so only "work" is written, and no names of people.

### Owner decisions, 28 December 2026

- "Yes, send all six" (the six points below).
- A positive balance of the loan business is business money and does not count.
- "Yes, read that page" (the cash position page of the loan app), confirmed with Allow: test versions only, read only, the loan app unchanged. PROD untouched.

### The six points

1. **Shifting bar.** The cause: a classic scrollbar comes and goes (in three places: the page below 1051 px, the content of `main` above it, and when a window opens and the page is made unscrollable), so the bottom bar and the Expense and Work buttons moved a few pixels between screens. Fixed with `scrollbar-gutter: stable` only where scrollbars take room (a `.scrollbars` mark on the page; phones with overlay scrollbars are unchanged). A browser test shows scrollbars, compares positions over all screens and with a window open, and fails without the fix.
2. **Order.** By the day of the transaction, then by when it was recorded, both newest first. The server already did this for Transactions, an account and Deleted (now pinned by a test). The Income page, unpaid and paid, is by work day (other income: its own day) newest first, then by when recorded; this replaces "oldest first" of B9. If more than 500 are unpaid, the newest are listed. The paid part stays the month in which it was paid.
3. **"Not Paid Yet"** is not shown when nothing is unpaid (and nothing waits on the device). After the last one is marked paid the focus moves on; Undo brings the part back.
4. **Work button:** solid green with white text beside the solid Expense button, tokens in `tokens.css` for light and dark (text at least 4.5), also pressed, focus, high contrast, forced colours, sidebar and full control. It stays clearly a button and not the "Paid" action.
5. **Transactions colours and dates.**
   - Money in (income, refund) is green with +, expense red with −; transfers, opening balances, corrections and Deleted entries keep the normal colour. The sign stays, so colour is never alone. The same in an account and a budget.
   - **Dates:** a row "Dates" under "Show" ("All Dates" without one) opens a window with From and To and a month calendar; tap the first day, then the last; one day alone is a period; steps between months; "All Dates" clears it. The week starts on Monday in English and Sunday in Thai; Thai shows the Buddhist year; days after the last possible entry day cannot be tapped; one tab stop, arrows, Home/End, PageUp/PageDown, Enter. It works with Show; both are kept between screens until the person signs out or closes the app, and are shown in the tint while they narrow the list. What is saved outside the list shown says so ("Not in the list shown."), not for unpaid work.
   - **Server:** `GET /api/transactions` takes `from` and `to` (YYYY-MM-DD, both days included, each alone allowed; from after to is 400 `to`), not together with the month and category of a budget; the cursor stays right. An old website is not affected.
   - **Waiting entries** on the device are always shown, outside the period too, so what waits is never missed. Without a connection the list is as before.
6. **What the loan business owes a person (second figure).**
   - The wallet API reads a second page, the loan app's cash position page, with the caller's own token, the same limits as the partner list (4 seconds, no redirect, no `Origin`, at most 65,536 bytes). It is asked only when the person whose profit is asked for is the one in `LOAN_CASH_PERSON` (a wallet user id; only with `LOAN_READ_ORIGIN`; the API refuses to start otherwise), and then at the same time as the partner list. The person's cash holder is the one whose label equals the person's partner name (spaces, letter case and Unicode form ignored); none, several or anything unexpected counts as unavailable.
   - **Kept:** the owed amount of that one holder (never below zero), in satang, rounded as the profit is. The page also holds other holders, single accounts and business totals; all of that is dropped at once: never kept, sent on, logged or put in an error. A positive balance is not counted and not shown.
   - **Answer:** `GET /api/loan-profit` keeps `status` and `unsettled` (so the B9 website works) and gains `owed`: an amount (`ok`), `none` (not this person, or zero) or `missing` (not available). One part failing does not take the other with it where the website allows. The log has outcome words only, with its own event name.
   - **Website:** counted in net worth (card and page). The Net Worth page has a row "Owed by the loan business" in the group of the loan profit, only when there is an amount; the two loan figures are no longer repeated under the total. While not available the card says "Incomplete" and the page has the row "… unavailable. Not included." with one Try Again for both figures. Works in the other person's app, read only and full control. Not stored on the device.
   - **Setting:** Terraform `loan_cash_person` (default none = off, only with `loan_read_origin`; `prod` too since release 1.0.0). The value is an opaque wallet user id of that environment's own database; no name, email or holder id is in Git, and tests use invented names. It is switched on at release, after the website.

### Release order and way back

The API, then the website, then the setting; the B9 website works on the new API but does not know the second figure. Going back is the other way round, because the B9 API refuses `from` and `to`. Switch the second figure off by removing `loan_cash_person` from `dev.tfvars` and applying. Going back to B9 loses only the new screens and rules; nothing stored changes.

### Tests

Database tests with a fake loan service (amount, zero, positive only, no holder, two holders, odd text, 403, 500, slow, too long; nobody else causes the request; the super user in a view and with full control; nothing of the rest in answer or log), configuration and Terraform tests, browser tests for the row, the sum, "Incomplete" and Try Again, the dates window, and scrollbars. Results are in the change note.

## B11 build design

Batch B11 (28 December 2026). Website only: no database, API or loan app change. On DEV since 28 December 2026. Public repository: only "work" is written.

### Owner decisions, 28 December 2026

The five points below. "Only what I see" for the language; "make update automatic"; no new explaining texts.

### The five points

1. **Language in the other person's app.** Settings there ends with a row "Your Language" / "ภาษาของคุณ" (English, ไทย), below what belongs to the other person, in read only and full control, also offline. It changes only what the viewer sees (strip, bar, windows, messages, spoken text, the page `lang`, dates). It starts in the viewer's own language, is kept in memory per person until the app is closed or reloaded, and is never sent or stored; no command is sent and the other person's stored language stays. On leaving, the viewer's own language is back at once.
2. **Updates apply by themselves.** The card "A new version is ready" and "Update Now" are gone. The app looks for a new build on opening, on return and every minute while open (15 minutes until 30 December 2026). While it is open, a ready build is applied (the new worker takes over, then the page loads again once) as soon as nothing registered in `apps/pwa/src/holds.ts` holds it up.
   - **On opening, as in the loan app (owner, 30 December 2026):** before anything is shown the app asks `/build-version.json` whether there is a newer build. If so it shows only "Updating", brings the new build and opens in it, so the old one is never seen. Without an answer within 1 second, without a connection, or when the new build is not there within 10 seconds, the build on the device opens and the new one comes as described above. Differences from the loan app: that one waits up to 15 seconds for the answer and 20 for the build and then shows an error, and while it is open it asks for a tap on Update.
   - **Always holds:** an open window or form, a save or send without an answer yet or that can be sent again, an order that is not saved, the sign-in window, signing out, the other person's app (a reload would land in one's own app).
   - **Undo** holds always for its first 5 minutes, by the clock, and afterwards only while the person is there.
   - **Holds only while the person is there** (`seen`): a list narrowed by Show or Dates, an open swipe, a finger down, and 5 seconds after a touch or after something ended. A hidden page does not wait for these.
   - **No loop:** a build loads the page again at most once; the build is written on the page's own history entry, and where that cannot be written the page is not loaded again. The first install never reloads. The address, so the screen, stays; what waits on the device stays.
   - **Several tabs:** the first idle tab applies it; one with an open form keeps everything typed and reloads once idle. The service worker keeps the previous build's files on the device (older ones are removed), so a tab still on the old build does not ask for a deleted file. A build that is installed is complete offline.
   - Every touch is also heard so that an iPhone shows a pressed button (`:active`).
3. **Net worth window:** the group with the loan profit and the owed amount has the title "Loan Business" (ธุรกิจสินเชื่อ), also while loading or missing. Since release 1.0.3 both rows have the icon of the loan app of the same environment (`loan.png` in both icon folders, made from the loan app's 512 px icon).
4. **Day headings in Transactions** (Today, Yesterday, dates): 20 px (`--type-title3`), bold, in the label colour; the same in an account, a category and Deleted; other group titles stay small and grey.
5. **Glass buttons.** Expense (red) and Work (green), as the amounts they lead to and the same in DEV and PROD (owner, 2 January 2027, release 1.2.0; before, Expense had the tint and Work a more yellow green), are 82 % colour in light and 84 % in dark, with a blur of 8 px so the list shows softly behind, a light rim and bright top and bottom edges, and a small soft give when pressed (reduced motion: light only). White text is at least 4.5:1 over the worst backdrop. Solid for more contrast, reduced transparency, no blur support and forced colours. In the sidebar the same material on the plain ground. They still differ from the bar and from each other. The black Exit button of the read-only app keeps its solid look and may get the press.

### Release and way back

Website only, after GitHub's full check. Going back to B10 brings back the card "A new version is ready" and the old behaviour; nothing stored changes.

### Tests

Unit tests for the holds register; browser tests for updates (applied by itself; not while a form with text is open, and then after closing it; not while the other app is open; two tabs; once only; with waiting entries; signed out; a hidden page) and for the language row (no command sent). Results are in the change note.

## B12 build design

Batch B12 (29 December 2026). Website and API only: **no database change** and no loan app change. On DEV since 29 December 2026. Public repository: only "work" is written.

### Owner decisions, 29 December 2026

Budgets are confusing for the first release: off the screens, table and code kept. Overview shows the month by category, expenses then income, in green and red. Search in Transactions.

### Budgets hidden, not removed

- One build setting, `VITE_BUDGETS` (`on` or `off`, default `off`; anything else stops the build), read in `apps/pwa/web-config.ts` and used through `src/features.ts`. DEV and PROD do not set it.
- Off: no Budgets in More, the sidebar, Overview or a category screen, and no text about budgets. `#budgets` and `#budget/...` (also under `view/`) replace the address with Overview (`insteadOf`), also in the other person's app.
- Kept: the table, saved budgets, `GET /api/budget`, the budget command, the components and their tests.
- **Tests:** a third test website is built with the setting on (`dist-test-budgets`, `BUDGETS_APP` in `playwright.config.ts`) and the budget specs run against it; other specs run on the normal build, and a test checks that the normal build shows nothing of budgets and has no budget code in its files.

### Overview by month

- The Net Worth card stays on top. Under it the month with back and next buttons and the device's month list; not later than this month; the month is in the address (`#overview/<month>`, like Income) so that Back from a category returns to the same month.
- "Expenses" then "Income", each with its total and a card with a row per category: icon, name, share, amount, chevron; largest first. Expenses red with a minus, income green with a plus; a category where refunds exceed spending is green with a plus and has no share; zero has no sign. Share is of the categories above zero in that part, whole numbers, "<1%" below one half and at most 99% when more than one row has a share. While another month loads, the old figures stay dimmed under its name. Categories without entries are left out; a part without entries shows its title with 0 THB and no card.
- Counted: the person's own live expenses, refunds and income by the day of the entry (income by the day it was paid), in whole baht. Transfers, openings, adjustments and unpaid work are in neither part.
- A row opens `#category/<id>/<month>`: the category, the month and amount, then the entries by day as in Transactions (work too), without repeating the category in each row. It works for income categories.
- `GET /api/month?month=YYYY-MM` (also with `as`): `{month, expenses, income}`, each a list of `{categoryId, amount, count}`; refunds are taken off expenses, so an amount can be below zero. `GET /api/transactions` with `categoryId` and `month` now also answers for income categories and with the same counting rule. The website refreshes after any entry, including work paid, unpaid, changed or deleted. Net worth and the month load and fail separately.

### Search in Transactions

- A field above the Show and Dates rows searches all entries on the server, a page at a time, together with an account or Deleted and with Dates. It asks about 300 ms after the last key, the latest answer wins, and the old list stays dimmed until then. "No Results" when empty. Escape clears the field; Enter puts the keyboard of a phone or tablet away.
- `POST /api/transactions/search` is a pure read: read-only database transaction, no command, no `for`, `as` allowed (read only and full control), same sign-in and origin checks. The body holds the narrowing fields (`accountId`, `show`, `from`, `to`, `limit`, `before`) plus `search` (1 to 60 characters, trimmed, spaces as one, no control characters) and, when the text is a number, `amount` (digits with an optional decimal part, written with a point). Any other field or query is 400.
- **Privacy:** the text is never in an address, the request log, the page address or title, or on the device; it lives only in the page's memory and is lost like the Show and Dates choice. The body is not logged.
- **What matches:** part of the merchant, the note or the category's name in English or Thai, since 29 December 2026, after B12 (any case; `%`, `_` and `\` are plain characters; Thai digits count as digits). A number matches an amount as shown on the entry (the original amount, the account's amount, or the baht value; baht without a decimal point matches the whole baht shown, otherwise the exact amount), not a part of a number (18 does not find 1,890); a number is also looked for as text in merchant and note.
- **What cannot match:** only what the person is shown in that entry. For a transfer between two people, the other side's amount, account or note are not matched, because the row policies give each side only its own line.
- After an entry changes, the searched list is asked for again; there is no matching rule in the website. It holds an update up while a search is shown, like Show and Dates.

### Release and way back

API first, then the website. Way back: the website first, then the API. The B11 website works on the new API and the new website needs the new API (`/api/month`, search). Nothing stored changes.

### Tests

Database and API: the month read, income categories, search (text, wildcards, amounts in THB, JPY and USD, dates, account, Deleted, paging, transfers between two people, viewed person, read only, refused input); unit tests for the breakdown; browser tests for Overview, search, icons and the budget build. Results are in the change note.

## B13 build design

Batch B13 (30 December 2026). On DEV since 29 December 2026. **No database change.** Public repository: only "work" is written.

### Owner decision, 29 December 2026

Payment often comes as a lump sum, so the Income page lets several unpaid entries be ticked and marked as paid together, with the subtotal of what is ticked beside the total.

### Screen

- Each row in "Not Paid Yet" has a check box of its own (50 px wide, as high as the row, apart from the row's button); the rest of the row still opens the entry and the swipe is unchanged. Read only has no boxes; full control has them and everything goes to the other person. Without a connection the boxes are disabled and no button shows; ticks stay until it is back.
- When something is ticked, a subtotal with the count stands on the line of the total, by the same sum rule (`unpaidSum`); it wraps below, right-aligned, when it does not fit. A sticky "Mark as Paid" or "Mark N as Paid" button follows the last row; when it would cover the row just ticked, the page scrolls until that row stands above it.
- Its window has the sum, "Paid On" (the present work day) and "Account" (the default account, else the one all share, else the first open one; the person's open accounts only), and one Save. What arrives and the baht value come from the account and day for each entry, with online rates. If one of several has no fresh rate, one line names the currency, says to mark it on its own, and Save is not allowed. A single one without a fresh rate opens its own form instead, where the amount is typed.
- After saving, each entry is its own paid entry, the ticks are gone and the message "N marked as paid" has Undo that takes all back at once. If one of them was changed on another device meanwhile, the message says so and Undo stays for the rest.
- Ticks are in memory only; an entry no longer unpaid is unticked; they stay over a reload of the list and another month, and go when the page is left. An update waits while something is ticked (`seen`, like other choices). At most 100 can be ticked.
- A failure with an unknown outcome is sent again with the same request id. On a conflict the list is loaded again and the ticks still unpaid are kept.

### API

- `work.pay_all` with `{paidOn, accountId, works: [{workId, version, accountAmount, bahtAmount}]}` and `work.unpay_all` with `{works: [{workId, version}]}`, on `POST /api/commands` (with `for` as elsewhere). 1 to 100 entries, none twice, no other field. They are creating commands, so they take **no `expectedVersion`**: each entry carries its own version, which is the one the person saw.
- All or none in one database transaction, idempotent by request id, audited as the single commands. Each runs the same code as `work.pay` or `work.unpay`.
- **Lock order:** all payments and entries are held first, each kind ordered by id, and then the accounts, before any change; so two requests at once cannot wait for each other. The first refusal ends all, with the usual codes and `current`. The answer is `{works: [...]}` in the order asked.
- `work.pay` and `work.unpay` are unchanged, so the B12 website keeps working on the new API.

### Release and way back

API first, then the website. Way back: the website first, then the API. Nothing stored changes. Results are in the change note.

## B14 build design

Batch B14 (30 December 2026). Website only: no API and no database change. On DEV since 30 December 2026. DEV only.

### Owner decision, 30 December 2026

Asked why the loan app opens at once and whether this app can do the same. The proposal was approved: the last figures at once with a small "Updating" sign; an expense or income can be added at once and other changes after the sign-in is confirmed; the copy goes on signing out; older than 24 hours is not shown; the same for both people; nothing of the other person's app is saved. Figures then lie on the phone (below).

### The saved copy

- **Where:** an optional field `copy` inside the existing form record (same IndexedDB database, store and key; database version 1 and `SCHEMA` 1 unchanged). A new store would have made the older website fail with "newer". The older website ignores `copy` and drops it at its first write.
- **What:** `Copy` in `waiting.ts` (`COPY_FORMAT` 1), built field by field (`copyOf`; nothing else comes along): the person's id, name, currency, language and version; the other person's name; currencies; own accounts in full with balance and baht value; categories and their order; net worth of the accounts only; the current month's totals by category; the first 50 transactions of the unfiltered list (amounts, days, merchants, category, account lines). **Not kept:** notes, who entered or changed something, the baht values of transactions, email, token, rates (the form part has them), loan figures, budgets, the Income page, other months, searches, filters, deleted entries, anything of the other person's app.
- **Written** only by one's own session, never from the other person's app. After a successful load, 2 seconds later, the session reads the month and the first page; when both answer and no later load has answered, it writes the copy. A failure writes nothing; an earlier copy stays. The later answer wins between tabs.
- **Shown** (`usableCopy`) only when: the format and shape fit; it is the same person the sign-in itself remembers on this device (`rememberedBy`, from the sign-in's own storage, the id only; none in a private window or on first launch, then nothing opens early); it is not older than 24 hours and not more than a minute ahead of the clock. A copy of another month is shown without its month part.
- **Deleted:** with the whole record on sign-out, on an ended sign-in or no access, and when the sign-in says another person or nobody. At opening, a copy that is too old, from the future, damaged or of another format is dropped alone (`dropCopy`); the forms stay.

### Opening

- With a usable copy the app opens at once with the figures, and "Updating" in the top bar once that takes longer than a second. A phone beside a word button shows only the turning ring. When the first load succeeds, new figures replace the old ones in place and the sign goes. After 15 seconds without an answer, or when the browser is offline, the sign becomes "Offline" with the time. Measured (Chromium, sign-in held 1 s, API 0.2 s): figures after 96 ms with a copy and 1,245 ms without.
- Without a usable copy it is as before: "Connecting", then the offline forms or "Open once with a connection". A different answer from the sign-in removes the first person's whole tree in the same render; none of their figures can show under another person.
- **Before the first load:** look at everything in the copy and add an expense, income or work (kept on the device, sent once the same person is confirmed and the load is in). Edit, delete, transfer, mark as paid, changes of accounts, categories, settings and rates, and the other person's app stay in place but switched off; Transfer and a tapped transaction say "Available in a moment". Categories and Exchange Rates can be opened to look. Search, filters, "more", deleted and other months wait for the load. Income shows the usual loader. The loan part is not saved: the card shows its loading look, then the missing note if it cannot be read.
- No connection at all: a copy under 24 hours old shows the last figures with "Offline" and the time, and the forms work; older or none, as before.

**A lost first answer (release 1.1.0).** When the first read at opening fails although there is a connection, the app asks again after 2 and 5 seconds, then every 30. A list that is empty in the saved copy says that it is loading or needs a connection, never that there is nothing.

### On the device, in plain form, and the risk

Added: own account names with balances and baht values, net worth of the accounts, the month's totals by category, the last 50 transactions (amounts, days, merchants) and the other person's display name. They are not encrypted. Anyone who can open this browser profile on the unlocked phone, or read its storage, can read them without signing in, for up to 24 hours after the last load and on disk until the next sign-out or load. The phone's lock is the only protection.

### Release and way back

Website only. Way back: publish the earlier website; it ignores and drops the copy. Results are in the change note.

## B15 build design

Batch B15 (30 December 2026). Website and CI only: no API and no database change. On DEV since 30 December 2026. DEV only.

### Owner decisions, 30 December 2026

Segment the Income page by date under the displayed month, as Transactions does; a way to select all unpaid work to receive it at once; faster tests on GitHub, in the way of the loan app.

### Income page

- **Paid part:** under "Paid in <month>", work is grouped under the day it was done and any other income under its own day, newest first, with day headings as in Transactions (owner, 30 December 2026; the first release had the day of the payment). The month and its total stay those of the payment, as in Overview. The amount is green with a plus as in Transactions, without the word "Paid" (owner, 30 December 2026); the day of the payment is shown only when it is another day ("Paid 29 Dec"). This replaces the B9 "Paid <day>" row text.
- **Subtotal of each day** (owner, 30 December 2026), beside the day in Income and in Transactions, as a solid green or red label, or a grey one for 0 (owner, 30 December 2026, chosen from a mock-up of three): income and refunds less expenses in baht, with a plus or a minus; transfers, opening balances and corrections do not count. It shows nothing for a day that can go on below "Show More", or where the value in baht of an entry is not known. With a search or a filter it is the sum of what is shown. Not in an account (its currency can be another one) and not in Deleted. Income goes by the day of the work and Transactions by the day of the payment, so the same day can differ between the two. The saved copy keeps the value in baht of its entries for this.
- **Select All:** one box above the boxes of the rows in "Not Paid Yet", shown when at least two unpaid entries can be ticked together. It leaves out those that must be marked alone (for example one with no fresh rate), ticks at most 100 (the first in the order shown), and shows a dash unless every row is ticked. A tap on it with everything ticked clears the ticks. It is shut offline and while updating. The rest is as in B13 (one window, one Save, one Undo).

### Faster browser tests

- **Marks:** a test may have the tag `@desktop-iphone` (not run on either iPad) or `@desktop` (run on the computer only); `grepInvert` in `playwright.config.ts` does it. **No mark means every device.** A mark is for a test that surely does not depend on the screen: it checks data, sending, storage or words, and no size, colour, touch, scrolling, focus or tabs. Each iPad now starts 172 of 328 tests (before 324), the iPhone 327, the computer 328.
- **Parts:** `scripts/browser-test-part.ts` splits the files of a project over machines by their measured seconds (`tests/e2e/seconds.json`), the longest file first, each to the part with the least so far; a file stays whole. CI runs six machines instead of four: the computer and the iPhone in two parts, each iPad in one. Renew the seconds with `node scripts/browser-test-part.ts --measure <log files>` from the logs of all parts of a project.
- **Install:** a slow package server is left after 90 seconds and the next one tried.
- **Cost accepted:** a fault that only an iPad shows, in a test about data, could be missed.
- Before: about 21 minutes in total (computer 11:51, iPhone 20:33 of which 4 minutes one slow download, iPad upright 12:43, on its side 16:56). After: 8:47 in total, the longest machine 8:20.

### Release and way back

Website only for the Income page; the CI change has no release. Way back: publish the earlier website, and restore the earlier workflow. Results are in the change note.

## Account logos (release 1.0.1)

Owner, 30 December 2026: store a round logo for each account, let each account have its own uploaded, and draw a picture of cash for cash.

- **Database (`V8__account_logos.sql`):** `app.accounts.logo text NOT NULL DEFAULT ''`: empty, or a `data:image/png` or `data:image/jpeg` address of at most 16,384 characters. It has the rights, versions and history of the rest of the account.
- **API:** `logo` comes with the account, not with `/api/other-accounts`. `account.create` and `account.update` take it optionally: left out, it stays; `''` removes it. The API reads the picture's own header: really PNG or JPEG, square, 16 to 512 px. Whoever may change the account's name may change its logo.
- **Website:** a circle in Accounts, the account, Net Worth and archived accounts, and large at the top of Add and Edit Account, with Choose Picture and Remove Picture. The picture is cut to its middle square and made 144 px on the device; the original goes nowhere. Without a logo there is a drawn one for the type: banknotes and a coin for cash. The saved copy holds the logo too.
- **Bank logos are data.** They are trademarks and this repository is public, so none is in it.
- **Release and way back:** V8, API, website, then the logos. The 1.0.0 API and website work on V8. The 1.0.0 API refuses a command with a `logo`, so to go back, take the website back first.

## Gold accounts (release 1.1.0)

### Owner decisions, 1 January 2027

- A new type of account for gold, held in baht weight (96.5%). Buying and selling are recorded with their price and compared with the daily Thai price. Built from accepted mock-ups, on DEV; PROD needs the owner's word.
- Gold bars only for now. The profit of a sale is shown with the gold and never counts as income. Both were recommended and accepted with the mock-ups.

### How it fits in

- **Unit.** Gold is one more unit next to the currencies, `GLD`, in thousandths of a baht weight. An account has the type `gold` exactly when its unit is `GLD`. It is never offered as a currency.
- **Net worth page** (owner, 2 January 2027, release 1.2.0): the row of a gold account, and no other, says below the name what the gold held has gained or lost, with the percentage, in green or red. Overview does not.
- **Buying and selling** are transfers between a baht account and a gold account of the same person, so they are neither expense nor income, and lists, totals and net worth treat them as such. The price per baht weight is kept as typed; the total is what was really paid or received, and that is what counts.
- **Gold already owned** is the opening balance of the account: weight, day and the total paid.
- **Average cost.** A purchase adds weight and cost. A sale takes away cost in proportion to its weight; what was received above that is its profit. Nobody can sell more than they held on that day.
- **Value.** Weight times the price at which shops buy bars back, because that is what the gold would bring.

### The daily price

From the Gold Traders Association (`goldtraders.or.th`), the buying and the selling price of a 96.5% bar. It is asked by the API when somebody opens an app in which there is gold, their own or (from 1.1.1) another person's, read only or with full control, or the Buy or Sell sheet, at most every ten minutes, and nothing about the person is sent. The price of a day is kept as a rate like the others and follows the source during the day; one that a person types wins. The association offers no published service for programs: this is the address its own website reads, so it can change or stop, and then the last price stays, with its day, and one can be typed. Past days cannot be asked for. It answered a request from Google Cloud on 1 January 2027.

### Release and way back

Migration V9, then API, then website. V9 only adds. Going back to 1.0.3 with a gold account in use is not intended: archive it first.

## Login across the two apps

**Requirement (owner):** the same two user accounts as the loan app, and signing in to one signs in the other.

**Method: decided, option A (owner, 26 December 2026).** iOS keeps each Home Screen app's storage separate (published sources, not device-tested), so automatic login between two icons is not possible there.

- **A. Two separate apps (chosen).** Same Google accounts; one sign-in per app per device, which persists until sign-out. Signing out of one leaves the other signed in. No loan-app code change beyond the authorized-domains list.
- **B. One installed app with a switcher (not chosen).** Coupled releases, a shared origin and loan-app rework.
- **Rejected:** a custom token or shared cookie, because the loan app's APIs accept only google.com sign-ins.

**Allowed people.** The `users` table is keyed by the Firebase user id, which is the same in both apps, plus verified email. Two rows are entered per environment by an owner-authorized step, never in Git.

## Infrastructure

**DEV exists since 26 December 2026** (owner approval that day). Files, set-up order, releases and undo: [infrastructure/README.md](../infrastructure/README.md). PROD: release 1.0.0, [change note](../Change%20Logs/CHANGE_NOTES_RELEASE_1.0.0_2026-12-30.md).

**Addresses (owner decisions, 26 December 2026):** DEV `dev-wallet.mw-credit.com`, PROD `wallet.mw-credit.com`. Both were free in DNS and in this project's Hosting that day.

**Owned by this repository, one set per environment (dev, prod):**
- Hosting sites `mw-personal-financials-{dev,prod}-737787224638` at those addresses, each with a Firebase web app.
- Cloud Run `mw-pf-api-{dev,prod}`, each with its own service account.
- Databases `personal_financials_{dev,prod}`, each with a no-login owner role and a separate runtime role.
- No bucket and no secret: version one stores no files, and the API signs in to the database with its Google identity.

**Once for both:** image repository, build identity and source bucket, and the Terraform state bucket `mw-personal-financials-tfstate-737787224638` with separate prefixes per environment.

**Shared, still owned by MW-Credit-App:** project and APIs, Firebase, sign-in configuration, database server, DNS zone and token. This app's own DNS records are kept here (`infrastructure/dns`).
- Change needed there for each environment: add its address and its `web.app` address to the fixed `authorized_domains` list in `infrastructure/dev/auth-read.tf`.
- **WARNING.** The additional-domains variable defaults to empty and the committed tfvars do not set it. Applying without its private value would remove the loan app's PROD sign-in domains.
- Record the new consumer in the Credit App's `Environment_Inventory.md` and `infrastructure/ecosystem-shared/README.md`.
- Deploy federation accepts only the loan repository; automatic delivery from this repository would need its own.

**Allowed list.** The `users` table is the allowed list (Archie's design; Forge had suggested a secret). The two rows are entered by an owner-authorized step (see Login across the two apps). The two real email addresses may be in the DEV database, because sign-in needs them; all other DEV data is synthetic (owner decision, 26 December 2026).

**Isolation.**
- Revoke PUBLIC CONNECT on both databases at creation, before any data, and grant CONNECT only to that environment's roles. Otherwise every login could connect, and `codex-cloud-read` could read every table through `pg_read_all_data`.
- `codex-cloud-read` gets no access (owner decision, 26 December 2026).
- Unavoidable access: `postgres`, the `codex-cloud` administrator and project Owners.
- Sign-in tokens of both apps carry the same project audience, so the API checks its own allowed list on every request and excludes the loan app's test account.

**Recovery.** For DEV the shared server's daily backups (7 kept) are enough (owner decision, 26 December 2026), and so they are for PROD, together with the point-in-time recovery (owner decision, 30 December 2026). Backups and 7-day point-in-time recovery cover the whole server. An in-place restore would rewind both apps and the agent database. To recover one app: clone or restore to a temporary instance, export that database, load it under a new name, verify, switch, then delete the temporary instance.

**Connections.** The server limit is 200, alert at 160. The loan app's configuration allows about 60 (Forge's calculation), plus agent, Metabase and tools. This app adds at most 4 per environment (two instances with the present pool of 2), briefly double during a deployment, and each of its databases refuses more than 20.

**Cost.** No new database server; Cloud Run scales to zero, but a Cloud Scheduler job calls each API's `/health` every 2 minutes, so it stays awake (since 30 December 2026); small usage charges. The shared small database tier is the main capacity risk.

**Checked live on 26 December 2026, read only:** the sign-in list holds five addresses, all of the loan app; connections peaked at no more than 31 of 200 in 14 days; about 1 of 10 GB of disk is used, and the disk grows by itself; the new names are free. Memory reached 87% and processor 95% at peak.

**Checked in the database that day:** PUBLIC cannot connect to `loan_manager_dev`, `loan_manager_prod` or `mw_agent`; it can connect to `postgres`, which holds no app data. Cloud SQL records every grant under `cloudsqladmin`, so rights are switched off with `GRANT ... WITH INHERIT FALSE, SET FALSE`, not revoked "granted by" oneself.

## Open questions

- Hand-typed rates: settled by B7. Rates of the nine currencies come online; KRW, TWD and VND stay typed (owner, 28 December 2026).
- A narrower route in the loan app for the two figures in net worth.
