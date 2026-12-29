# Change notes — batch B12, budgets hidden, Overview by month and search, 29 December 2026

## Purpose

Three owner points (29 December 2026): for the first release budgets are confusing, so they leave the screens while the table and code stay; Overview shows the month by category, expenses then income, in green and red; Transactions gets a search. Built in the working tree on top of B11 (62c3548). **No database change and no loan app change.** The repository is public, so only "work" is written.

## Changes

1. **Budgets off the screens.** Build setting `VITE_BUDGETS` (`on` or `off`, default `off`; anything else stops the build; not set for DEV or PROD). Off: no Budgets in More, the sidebar, Overview or a category screen, no text about them, and `#budgets` and `#budget/...` lead to Overview, also in the other person's app. Table, saved budgets, `/api/budget`, the command, components and tests stay.
2. **Overview by month.** Under the Net Worth card: the month (with back, next and the month list, not later than this month, kept in the address `#overview/<month>`), then Expenses and Income, each with a total and a row per category (icon, name, share, amount), largest first, red with a minus and green with a plus. A row opens `#category/<id>/<month>` with the entries by day. Transfers, openings, adjustments and unpaid work are in neither part.
3. **Search in Transactions.** A field above Show and Dates; it searches merchant, note and amounts on the server together with the account, Deleted and Dates. The text goes in the body of `POST /api/transactions/search` and never in an address, log, page address or on the device.

**Decided on the way:** the search is a POST that only reads, so the text stays out of the request log; a number must match an amount as shown, not part of one; for a transfer between two people only the person's own line can match; the budget browser tests run against a third test website built with the setting on.

**After the reviews:** old figures and lists are dimmed while new ones load; the month stands closer to its categories than to Net Worth; category screens do not repeat the category in each row or explain refunds; shares stop at 99% when there are several; Escape and Enter in the search field; the offline text of Overview and two Thai texts.

**API:** new `GET /api/month?month=` (also with `as`); `GET /api/transactions` with `categoryId` and `month` also answers for income categories; new `POST /api/transactions/search` (body fields `accountId`, `show`, `from`, `to`, `limit`, `before`, `search`, `amount`). Every older request is unchanged.

**Documents:** `docs/Solution_Design.md` (status, version one, Overview text, new B12 section), `README.md` (status, introduction, build setting).

## Checks

| Command | Result |
| --- | --- |
| Unit tests | 175 passed (Byte, local) |
| Database and API tests | 174 passed (Byte, local) |
| Browser tests | The changed specs, by area, passed locally |
| Independent review (Chase) | No high or medium finding. Low: `lower()` depends on the database's collation; checked on DEV, `en_US.UTF8`, so capitals are fine |
| Design review (Echo) | One must-fix and five should-fix, all fixed; the one about category names after the owner's answer (below). The five optional points are done too |
| GitHub run (full) | First run [52450912540](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52450912540) failed: five faults, all in tests (a count of the sidebar with Budgets, two measurements before the screen was there, a random id taken for an amount), corrected. Second run [52453615241](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52453615241) on `464b9f8` passed: 1,004 browser tests at the first try and one, Overview on the flat iPad, at the second, 63 skipped, 175 unit, 174 database. The cause of that second try was the test ("+2,500 THB" ends in "0 THB"); corrected after the release |
| DEV release | 29 December 2026, 06:01 UTC. API revision `mw-pf-api-dev-00011-hhq`, commit `464b9f8`, image `sha256:778f2b2bf303ce364348f162d75885d00ca230d8e83fcd5c6570620d33ee44d1`; Hosting version `b5fe03a8f9315307`, build `3b5df9fd6d50e7b3148ec01f`. Terraform changed only the API service and shows no difference afterwards; health, 401 without sign-in, 403 for another origin, sign-in page, page without a connection and both loan addresses are fine; no warnings except from these checks |

## Not run

- Signed-in screens online by the builder.
- A real iPhone or iPad, VoiceOver, and Thai read by a native speaker.

## Recovery

- Website first (`node scripts/publish-hosting.mjs rollback dd0a460b2605884e`), then the API (image `sha256:cdd211a493df68c0ab66ab9fc2086139dbb2b85cb939363de1b587aadd14bd99`). No database change, so nothing to undo there; saved budgets are untouched.

## Open questions

- None.

## Follow-up: category names in the search

Owner, 29 December 2026, after the release: search categories too. The API also looks in the category's name, in English and Thai, whatever the language of the screen, so an entry without a merchant is found by the title it shows. Accounts and kinds are still not searched. API only; no database change, and the website stays as released.

| Check | Result |
| --- | --- |
| Local | 175 unit, 175 database and API tests; search in Chromium and mobile WebKit, 12 passed |
| GitHub run (full) | [52533668584](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52533668584) on `be56ca3` passed: 1,004 browser tests at the first try and one, whole baht in Thai on the flat iPad, at the second; 175 unit, 175 database. That test most likely read a screen before it was there; its wait is corrected after the release |
| DEV release | 29 December 2026, 13:59 UTC. API revision `mw-pf-api-dev-00012-ht8`, image `sha256:63cafaf510b125cd2972305ad23e9f33d3f9621d22c4dca7da98c5ee83d94791`. Health, 401 without sign-in, 403 for another origin, Terraform without a difference, and both loan addresses are fine |

Way back: the API image of B12 (`sha256:778f2b2bf303ce364348f162d75885d00ca230d8e83fcd5c6570620d33ee44d1`).

## Remaining work

- None.
