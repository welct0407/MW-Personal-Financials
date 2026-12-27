# Change notes — batch B4, budgets, net worth and category icons, 27 December 2026

## Purpose
Build batch B4: monthly budgets per person, spending against them, net worth, an Overview screen, and an icon for each category. Built and tested on temporary databases, then released to DEV on 27 December 2026. The owner had approved that release for when the batch was finished, reviewed and the full GitHub run green; PROD stays separate.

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
| GitHub run 52065526417 (b541840, the released commit) | Success, 314 passed at the first try, 18 skipped |

## Accepted as they are
- In a whole-baht field a typed comma is a thousands mark, so "1500,50" reads 150,050. The field and the total show it before saving.
- Going back with the browser or a swipe while a sheet is open closes it without the discard question. Nothing is saved.
- Back from a category that was opened on Overview leads to Budgets.

## Not run
- The new screens online with a signed-in person.
- A real iPhone or iPad: the keypad on the first budget field, the month list, VoiceOver on the icon grid.

## Release to DEV, 27 December 2026
Commit b541840. PROD and the loan app were not touched.
- Database `personal_financials_dev`: V3 to V4 in one run, validated. All 19 starting categories got their icon, one version and one audit row each. People, accounts, transactions, entries, rates, commands, category names, existing rights and triggers were identical before and after.
- API `mw-pf-api-dev`: image digest `sha256:184d9b40b1f3a5b6de44b9318d994343d27f8a547e048b454c171f6a67105192`, revision `mw-pf-api-dev-00003-75k`. The plan changed the image only; a plan afterwards shows no changes. Without a sign-in 401, from another origin 403.
- Website: Hosting version `d04fd688a593f7c0`, build `424f9ebb24e65911aaea098b`, replacing `7b82ec949587e41a`. The Google window opens; `/licences.txt` is served as plain text.

## Recovery
Website first: `node scripts/publish-hosting.mjs rollback 7b82ec949587e41a`. API: put digest `sha256:d185c1c1af3e778be247f54ab09c223d551164006d22c97120e3d203ba6b2cad` back in `infrastructure/app/dev.tfvars` and apply. V4 stays; the earlier API and website work with it.

## Open questions
- None for the owner now; PROD is a separate decision.

## Remaining work
Trying the new screens on a real iPhone. Next batch: B5, use without a connection.
