# Change notes — batch B10, steady bar, order, colours, dates and what the loan business owes, 28 December 2026

## Purpose

Six owner points in one batch. Built on top of B9. **No migration is needed.** The repository is public, so only "work" is written and no names of people.

## Changes

1. **The bar no longer shifts.** On a PC the bottom bar and the Expense and Work buttons moved a few pixels between screens. Cause: a classic scrollbar comes and goes in three places (the page below 1051 px, the content of `main` above it, and when a window opens and the page is made unscrollable). Fix: `scrollbar-gutter: stable` only where scrollbars take room; phones with overlay scrollbars are unchanged.
2. **Order:** by the transaction's day, then by when it was recorded, newest first. Transactions, an account and Deleted were already so on the server (now tested). The Income page, unpaid and paid, is newest first by work day (replaces B9's "oldest first"); with more than 500 unpaid, the newest are listed.
3. **"Not Paid Yet"** is hidden when nothing is unpaid. After the last one is marked paid the focus moves on; Undo brings the part back.
4. **The Work button** is solid green with white text beside the solid Expense button, in light, dark, pressed, focus, high contrast, forced colours, the sidebar and full control. It is not mistaken for the "Paid" action.
5. **Transactions:** money in is green with +, expense red with −, other kinds and Deleted in the normal colour; the sign stays. A "Dates" row under "Show" opens From and To and a month calendar (tap first and last day; "All Dates" clears it). The week starts on Monday in English and Sunday in Thai. An active period or account is shown in the tint, and both are kept between screens, not after signing out. What is saved outside the period or account shown says so ("Not in the list shown."). The server takes `from` and `to` (both days included, each alone allowed; from after to is 400 `to`). Waiting entries on the device are always shown, so nothing that waits is missed.
6. **A second figure in net worth:** what the loan business owes the person. The API reads the loan app's cash position page with the person's own token, only for the one person in the setting `LOAN_CASH_PERSON`, and keeps one amount (a positive balance is business money and does not count). Other holders, single accounts and business totals in that page are dropped at once, never kept, logged or sent on. `GET /api/loan-profit` keeps `status` and `unsettled` and gains `owed`. The Net Worth page gets a row "Owed by the loan business", and no longer repeats the loan figures under the total; if unavailable the card says "Incomplete" and the page offers Try Again. Works in the other person's app in both modes. Off by default; no value is committed.

**Documents:** `AGENTS.md` (the link now reads two pages), `docs/Solution_Design.md` (new B10 section; order on the Income page and "one number" corrected), `infrastructure/README.md` (the setting and the second call), `README.md` (status).

**Owner decisions, 28 December 2026:** "Yes, send all six"; a positive balance is business money and does not count; "Yes, read that page" (confirmed with Allow): test versions only, read only, loan app unchanged. PROD untouched.

## Checks

| Command | Result |
| --- | --- |
| Unit tests | 169 passed |
| Database tests | 168 passed |
| Terraform tests | 14 passed |
| Browser tests | The affected specs passed in Chromium and WebKit |
| B9 website on the new API | 74 of 75; the one failure is a test of the exact old answer, which now also has `owed` |
| Independent review | No High or Medium finding. The scrollbar cause was proved by taking the fix away. Names are now compared without differences in spaces or Unicode form |
| UX review | Its four must-fix and four should-fix points are made |
| GitHub run | To be filled in |
| DEV release | To be filled in |

## Not run

- A real PC, iPhone or iPad; VoiceOver; Safari with scrollbars that take room.
- Thai has not been read by a native speaker.
- The real loan service: tests use a fake. Anything on PROD.

## Recovery

- No migration, nothing to undo in the database.
- Switch the second figure off: remove `loan_cash_person` from `dev.tfvars` and apply. Switch the whole loan read off: remove `loan_read_origin` too.
- Back to B9: the website first, then the API, because the old API refuses `from` and `to`. Stored data is unchanged. Release the other way round.

## Open questions

- A narrower route in the loan app for the caller's own figures is recommended before any PROD use (not decided).

## Remaining work

- Fill in the GitHub run and the DEV release.
