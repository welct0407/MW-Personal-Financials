# Change notes — batch B4, budgets, net worth and category icons, 27 December 2026

## Purpose
Build batch B4: monthly budgets per person, spending against them, net worth, an Overview screen, and an icon for each category. Built and tested on a temporary database only. V4 and B4 are not applied online. Owner approval, 27 December 2026: release B4 to DEV when it is finished, reviewed and the full GitHub run is green; PROD stays separate. Release order: database, then API, then website.

## Changes
- Database: `database/migrations/V4__budgets_and_icons.sql` (table `budgets` with row security, column `categories.icon`, icons of the starting categories; 5 second lock limit, fails whole and can be repeated).
- API: `services/api/commands.ts` (`budget.create`, `budget.update`, optional `icon` on the category commands), `reads.ts` (`/api/budget`, `netWorth` on accounts, `icon` on categories, `categoryId` and `month` on transactions), `handler.ts`, `formats.ts`, `icons.ts` (the 40 icon names).
- Website: Overview, Budgets and budget sheet (`Overview.tsx`, `Budgets.tsx`, `BudgetSheet.tsx`, `budgets.ts`, `months.ts`, `today.ts`), category icons (`category-icons.ts`, `labels.ts`, icon picker in `Categories.tsx`), and changes to rows, the entry form, the super view, wording and styles.
- Icons: Lucide 1.96.0 (ISC licence); three drawings from Feather (MIT) as the licence file states: shopping-bag, smartphone, ellipsis. Licence texts published with the website in `apps/pwa/pwa/licences.txt`.
- Tests: new and edited database, unit and browser tests.
- Documents: `docs/Solution_Design.md` (B4 build design, decisions, tables, batch table, status), `database/README.md`, `README.md`.
- Owner decisions, 27 December 2026: an icon of recognisable, reasonable size for each category; the set of 40 and one colour for all accepted the same day. Told to the owner, no objection: each person sets only their own budgets; unspent money is not carried over; an amount already planned for a later month stays; refunds count in the month they arrive; archived accounts count in net worth; a renamed starting category gets no icon until one is chosen.

## Checks
| Command | Result |
| --- | --- |
| `npm run check`, `npm run build:prod` | Pass, 78 unit tests |
| `npm run test:db` | 96 passed |
| `scripts/live-database.test.sh` | Pass; includes V4 on V3 data with renamed, archived and own categories, and V4 giving up behind an open reader with nothing changed |
| `npm run test:e2e`, desktop Chromium | 83 passed |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Compatibility with the version online (40cee8f) | Its API tests on V4 86 of 86, and against the new services 86 of 86; its browser tests against the new API 60 of 60; about 1,400 requests to it while V4 was applied, all answered |
| Independent review (Chase) | Server: no defects; budgets, spending and net worth equal an independent model in about 4,000 comparisons. Screens: no High or Medium; two Low accepted (below) |
| Screen review (Echo) | One must fix and six smaller points, all fixed |
| GitHub run and DEV release | See below |

## Accepted as they are
- In a whole-baht field a typed comma is a thousands mark, so "1500,50" reads 150,050. The field and the total show it before saving.
- Going back with the browser or a swipe while a sheet is open closes it without the discard question. Nothing is saved.
- Back from a category that was opened on Overview leads to Budgets.

## Not run
- A real iPhone or iPad: the keypad on the first budget field, the month list, VoiceOver on the icon grid.

## Recovery
Nothing of B4 is online, so revert the commits of this batch. V4 only adds a table and a column; `infrastructure/README.md` holds the way back for a later release.

## Open questions
- None for the owner now; PROD is a separate decision.

## Remaining work
Final checks, reviews and GitHub run (to be filled in above), then the release to DEV and its record.
