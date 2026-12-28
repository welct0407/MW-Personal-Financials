# Change notes — batch B9, work and income, 28 December 2026

## Purpose

Record work that is done first and paid later, see what is still unpaid, and mark it paid with a swipe. Built in the working tree on top of B8 (commit ddfa842); not committed and not online. DEV holds B8 with V6. This repository is public, so the notes say only "work"; the first work categories are data, entered at release by a private script outside Git.

## Changes

- **Work button.** The second button above the tabs is "Work" (the existing income button's place). Its window is the existing entry form: amount, work category, "Already Paid" (off), account (default preselected), day, multi-line note. "More" appears only above six work categories.
- **Noon changeover.** For work only, the default day changes over at 12 noon Bangkok time; before noon it is still the day before.
- **Income page** in the bar (Overview, Transactions, Income, More; sidebar too): "Not Paid Yet" in an amber block with its total and a "Not Paid" label on each row, then "Paid in <month>" with checks, its total and a month control. Ordinary income shows in the paid part too; "+" at the top right adds it. Unpaid work is outside balances, net worth, budgets and Transactions until paid; then it is an income in the chosen account, dated the day it is paid.
- **Swipe a row left to mark it paid** (short swipe shows the action, a long one pays; scrolling never pays; reduced motion respected). Without swiping, the row opens the entry, which has "Mark as Paid" or "Mark as Not Paid". Both are off without a connection. A message with Undo follows.
- **Categories** show three parts: Expense, Work, Income. Work and income categories never mix.
- **Offline:** adding work waits on the device like income (schema 2). Waiting income shows on Income and Transactions, waiting work only on Income, with its own row on Overview.
- **Other person:** read only shows the page without swipe; full control acts for the other person.
- **Data:** `V7__work.sql` adds `categories.work` and `work_entries`, with triggers that keep a paid entry and its income in agreement. New commands `work.create`, `work.update`, `work.pay`, `work.unpay`, `work.void`, `work.restore`; `category.create` takes `work`; `GET /api/income`. Transaction records also carry `workId`, `workedOn` and `workVersion`.
- **Decided while building:** marking not paid keeps the link to the (deleted) income, so it cannot be restored and paid twice; deleted unpaid work comes back only through Undo; unpaid rows are oldest first.
- **Documents:** `docs/Solution_Design.md` (new B9 section, tables), `database/README.md` (V7), `README.md` (status, migration list).

**Owner decisions, 28 December 2026:** the batch; "Yes, add them" for the new table and the Work group on DEV after GitHub's full check; PROD untouched.

## Checks

| Command | Result |
| --- | --- |
| Unit tests | 159 passed |
| Database tests | 159 passed |
| Browser tests | The affected specs passed in Chromium and mobile WebKit |
| B8 website on the B9 API | Passed |
| B8's 142 database tests on V7 | Passed |
| 600 parallel attempts at paying, undoing and deleting one entry, three times | No broken state |
| `scripts/live-database.test.sh` (V7 on a database that holds V6 data) | Passed: every row as it was |
| GitHub run 52283751562 (b1dcd07) | Failed: this script still expected V6, and in a wide font "Transactions" was cut in the tab bar of an upright iPad with large text. Both corrected |
| GitHub run | To be filled in |
| DEV release (V7, API, website, then the work categories) | To be filled in |

## Not run

- On a real iPhone or iPad, and with VoiceOver: the swipe, the amber block, the four tabs.
- Thai has not been read by a native speaker.
- Anything on PROD.

## Recovery

- Release order: V7, API, website, then the work categories by the private script.
- Website back to B8 on the B9 API: works; work categories show among income, unpaid work is not shown, paid work is income.
- API back to B8 on V7: works; the triggers keep paid work right. One case fails with a general error instead of a clear refusal: giving a paid work income a category that is not a work category.
- V7 stays; nothing removes it.

## Open questions

- None for the owner at present.

## Remaining work

- Fill in the GitHub run and the DEV release.
- Four unsteady tests were steadied (rates, budgets twice, layout); see whether they stay steady.
- Try it on a real iPhone and iPad and with VoiceOver; have the Thai read.
