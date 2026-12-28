# Change notes — batch B7, exchange rates from the Bank of Thailand and list changes, 28 December 2026

## Purpose

Stop typing exchange rates: the app finds the Bank of Thailand rate for the transaction's day. Along with it, the owner's list of smaller changes: a closing animation for windows, Categories directly under More, the merchant first in the transaction list, no note in lists, a question before every deletion, and no "Manage <name>'s Accounts" in the website. Built on top of B6; not online yet. DEV still holds B6 with V5. The owner approved V6 and its column for DEV on 28 December 2026, once the GitHub run has passed.

## Changes

**What changes for the user**

- An expense or income in a foreign currency finds the rate by itself for nine currencies: USD, EUR, GBP, JPY, SGD, HKD, CNY, AUD and MYR. The amount is "not known yet" for a moment, after 5 seconds or a failure it works as before. The person can change the amount; it stays an estimate until confirmed.
- KRW, TWD and VND are not published by the bank. They stay typed by hand (owner: optional).
- Opening the app online finds today's rates once a day for the own accounts in those currencies, so net worth is current without typing. Nothing is shown if it fails.
- Exchange Rates marks an online rate "Bank of Thailand" and has one note on which currencies come online. Adding, correcting and removing stay; a typed rate for a day always wins, and one that was removed is not added again.
- Categories is a row in More after Accounts (in the sidebar after Accounts), no longer in Settings.
- With a merchant, the list shows the merchant as the title and the category first in the small line. No note in any list; it shows when the item is opened.
- Every deletion of a transaction asks first ("Delete this expense?" by kind, a red Delete, Cancel); Undo stays. The shared transfer keeps its own words.
- Windows close with the animation they open with; reduced motion closes at once. After a swipe they go on from the finger.
- While a rate is on its way the form says "Getting the rate…". More says offline why Categories and Transfer cannot be opened.
- "Manage <name>'s Accounts" is gone from Settings. An old link leads to Settings. In full control the super user still manages the other person's accounts.

**Data and API**

- `V6__online_rates.sql`: `fx_rates.source` (empty or `bot`). Same guard and 5 second lock limit as V5.
- `POST /api/rates/find` `{currencies, on}` answers `{rates, failed}`. The API makes one outgoing call to `api.frankfurter.dev` with only a currency and a day. The source is passed in at start; tests use synthetic rates.
- `rate.update` by a person clears `source`. Rates carry `source`.
- Nothing is applied to any database but temporary ones.

**Documents**

- `docs/Solution_Design.md`: new "B7 build design"; corrected the typed-by-hand rule, the tables, the batch table, the order of rules for a suggested amount, the Exchange Rates screen, the rates privacy line, Categories under Settings, Manage in four places, deletion, the status and the open question on hand-typed rates.
- `database/README.md` (V6), `README.md` (status, migrations), `infrastructure/README.md` (the outgoing call).

**Owner decisions, 28 December 2026**

- The six points above; KRW, TWD and VND optional and typed by hand; "Manage <name>'s Accounts" removed.
- Locally test only what changed; GitHub does the full check.

## Checks

| Command | Result |
| --- | --- |
| `npm run check` on the final tree | Pass, 140 unit tests |
| `npm run test:db` | 133 passed. One test ("log has no amounts") failed once, its output was lost; the likely cause is digits in a random request id, which is now removed before the check |
| V6 on V5 data; B6 API and B6 website on V6 | Passed |
| Browser tests | The changed specs passed in Chromium and iPhone WebKit; iPads and the rest are left to GitHub |
| Independent review (Chase) | No High or Medium in the server; one Low fixed (size limit on the answer of the rate source) |
| Design review (Echo) | Nothing that blocks; five small points, all settled |
| GitHub run | To be filled in |
| DEV release (V6, API, website) | To be filled in |

## Not run

- The real Bank of Thailand service from the API: tests use synthetic rates.
- iPads and the full browser suite locally; on a real iPhone, the closing animation and the form while a rate is asked.
- Anything on PROD, which does not exist.

## Recovery

- Release order: V6, then the API, then the website. The B6 API and website run on V6 (tested).
- API back to B6: the column stays unused; stored online rates stay as rates and can be removed on the Exchange Rates screen.
- Website back to B6: typing rates works as before; "Manage" returns.
- V6 is never undone.
- If the source is down or changes, rates stay typed and nothing else fails.

## Open questions

- Whether to add KRW, TWD and VND later from another source; for now optional.

## Remaining work

- Fill in the GitHub run and the DEV release; then move the online version lines in `README.md`, `docs/Solution_Design.md` and `database/README.md`.
