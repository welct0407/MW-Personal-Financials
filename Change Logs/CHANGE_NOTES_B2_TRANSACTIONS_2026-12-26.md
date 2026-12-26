# Change notes — batch B2, transactions and balances, 26 December 2026

## Purpose
Build batch B2 as approved by the owner on 26 December 2026: opening balances, income, expense, refund, transfer, adjustment, foreign-currency entries and balances. Built, checked and reviewed on temporary databases only.

## Changes
- `database/migrations/V2__transactions.sql`: `transactions` and `entries`, balance and rate views, deferred checks, row-level security; API commands and reads, screens and tests (Byte).
- `docs/Solution_Design.md`: B2 build design, the access section and transfers between people; status, currency, balances, tables and batches updated. `README.md` and `database/README.md` brought in line.
- Owner decisions of 26 December 2026 recorded in the design:
  - Access: each person sees only their own transactions and the balances of their own accounts; a super user (the owner) has a read-only view of the other person's data and manages the other person's account details.
  - Categories: one shared list that both people can edit.
  - Accounts: every account belongs to one person (owner and currency never change); only that person's entries can be on it; one opening balance per account; live names unique per person; no joint accounts in this version. This replaces the same day's readings of a shared account list.
  - Transfers between people: one transaction recorded on both sides, from the sender's own account to an own account or the other person's; the other person's accounts are offered only after choosing that person; only the sender edits or voids; the receiver is fixed at creation. This replaces "an expense for the giver and an income for the receiver".

## Checks
| Command | Result |
| --- | --- |
| `npm run check` | Passed: lint, types, build, 42 of 42 unit tests |
| `npm run build:prod` | Passed |
| `npm run test:db` | 68 of 68 |
| `npm run test:e2e` | 45 of 45, desktop Chromium |
| GitHub run 51984744332 on `d9df0e6` (including WebKit) | `check` and `database` passed; `e2e` 160 passed, 8 failed: one test, "the largest amounts are never split or cut", in both languages and all four browser setups |
| That test after the fix, with the same wide font, Chromium and WebKit | 8 of 8 |
| GitHub run on the fix | Recorded with the next push |

The failure: at 320 px wide, the largest amount was 10 px wider than its field with the wider font on GitHub's machine. Amounts of 15 characters or more are now slightly smaller there.

## Independent review (Chase, screens)
No High or Medium defects. Covered:
- 100 typed and pasted amounts on en-US, de-DE and fr-FR.
- Privacy between the two people on one device.
- The super user's view sent GET requests only.
- Transfers created, edited, retargeted, deleted and undone, with right balances on both sides.
- Double tap, slow, lost, offline and hung saves each left one row.
- Dates around midnight in four time zones.
- 2,000 transactions: first 50 rows in 172 ms after sign-in; Show More 168 to 596 ms.

Two Low findings, both fixed by Byte with tests, after Chase's review:
- A decimal mark typed in a currency without decimals was swallowed (1.5 became 15). Digits after the mark are now ignored, typed or pasted.
- Save and Delete were still listed, though disabled, after "Deleted on another device.". Only Cancel is left now.

The first full browser run then found the tab bar 0.06 px too low at 440 px wide, from an earlier label change. The label size was corrected and all checks repeated.

## Not run
- Real Google sign-in.
- A real iPhone or iPad, and a screen reader on a device.
- A 401 while in the super user's view.
- Chase's pass in the Thai-language UI.
- iPad WebKit in Chase's pass.
- Any deployment.

## Recovery
Revert the commits of this batch. Nothing is deployed and no live database exists.

## Open questions
- Owner confirmation of the recommendations: no rates table yet, a transfer fee as a separate expense, no "spent by" field, no future dates.
- Owner confirmation of the Settings notice wording ("{name} can view your transactions and balances, and manage your account list. Only you can change your transactions."); recorded as design.

## Remaining work
The result of the GitHub run, then the B3 batch (rates table and screen, list of estimates).
