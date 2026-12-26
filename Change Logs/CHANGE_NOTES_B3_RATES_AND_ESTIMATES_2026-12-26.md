# Change notes — batch B3, rates and estimates to confirm, 26 December 2026

## Purpose
Build batch B3: shared exchange rates, the baht value of foreign accounts, a list of estimates to confirm, and Thai baht shown without decimals everywhere. Built and tested on a temporary database only. V3 and B3 are not applied online; they need the owner's go-ahead. Release order: database, then API, then website.

## Changes
- Database: `database/migrations/V3__rates.sql` (table `fx_rates`, view `account_values`, last column `is_real` on `rate_pairs`; 5 second lock limit, fails whole and can be repeated).
- API: `services/api/commands.ts` (`rate.create`, `rate.update`, `rate.remove`, `rate.restore`, `transaction.confirm`), `reads.ts` (`/api/rates`, `bahtValue`, `rateOn` and `estimateCount` on accounts, `on` and `isReal` on the rate hint), `handler.ts`.
- Website: `apps/pwa/src/rates.ts` (order of rules for a suggested amount), `Rates.tsx`, `Estimates.tsx`, and changes to the entry sheet, account lists, money display, wording and screens so THB shows no decimals.
- Tests: `tests/db/rates.test.ts`, `tests/unit/rates.test.ts`, `tests/e2e/rates.spec.ts`, `tests/e2e/ledger.ts`, and edits to existing database, unit and browser tests; `scripts/live-database.test.sh`.
- Documents: `docs/Solution_Design.md` (B3 build design, rates and currency rules, batch table), `database/README.md`.
- Owner decision, 26 December 2026: THB is shown without decimals everywhere. Recommendation, told to the owner and not objected to: satang can still be typed, are stored exactly and show only where that amount is typed or edited. Hand-typed rates are also a recommendation told to the owner, not objected to.

## Checks
| Command | Result |
| --- | --- |
| `npm run check` | Pass, 62 unit tests |
| `npm run build:prod` | Pass |
| `npm run test:db` | 86 passed |
| `scripts/live-database.test.sh` | Pass; includes V3 on V2 data and V3 giving up behind an open reader, with nothing changed |
| `npm run test:e2e`, desktop Chromium | 60 passed |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Independent review (Chase) | Server: no High or Medium; two Low, both fixed (lock limit, removed rates). Suggested amounts equal an independent model in 60,000 random cases. Screens: no defects |
| Compatibility | The website now online (5057025): 47 of 47 browser tests against the new API and V3. The API now online on V3: 72 of 73; the one failure is a fixed list of readable views that lacks the new one |
| Screen review (Echo) | One must fix and three should fix, all fixed; pages of 320 to 1920 px, 200% text, English and Thai, light and dark |
| GitHub run 52016667953 (231d82d) | Success, 223 passed and 15 skipped, but two browser tests only on the second try. One measured before the list was drawn (test corrected). The other found that a rate field had too little room beside a currency code with wide letters at the largest text size on a 320 px screen: the size limit in `style.css` went from 6.5vw to 6vw, and the test now always uses the widest code |
| GitHub run on the correction | See the branch's runs |

## Not run
- Applying V3 or releasing B3 online: needs the owner's go-ahead.
- A real iPhone or iPad: the keypad opening on the rate and charged fields, Return in the rate field, and VoiceOver.
- Switching to the view of the other person while a sheet is open.

## Recovery
Nothing of B3 is online, so revert the commits of this batch. V3 only adds objects (and one column at the end of a view); `infrastructure/README.md` holds the way back for a later release.

## Open questions
- Owner go-ahead to apply V3 and release B3 to DEV (database, then API, then website).
- Owner confirmation of the recommendations: satang typed but shown only where typed or edited; hand-typed rates; `transaction.confirm` as a separate command.

## Remaining work
The release to DEV after the owner's go-ahead.
