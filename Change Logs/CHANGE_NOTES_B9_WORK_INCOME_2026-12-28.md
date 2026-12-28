# Change notes — batch B9, work and income, 28 December 2026

## Purpose

Record work that is done first and paid later, see what is still unpaid, and mark it paid with a swipe. Commits b1dcd07 and 0763fd2, on DEV since 28 December 2026 with V7. This repository is public, so the notes say only "work"; the first work categories are data, entered at release by a private script outside Git.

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
| GitHub run 52286688588 (0763fd2) | Passed: 842 browser tests with no second try, 30 left out in WebKit as before, 159 unit, 159 database |
| V7 on DEV | Applied from 6 to 7. Every row of the ten tables compared is as it was; 8 new rights and 6 new triggers |
| API on DEV | Revision `mw-pf-api-dev-00008-mdz`, image `sha256:90f51496…7f8`; health answers with 0763fd2, 401 without sign-in, 403 from another address, Terraform plan clean |
| Website on DEV | Hosting version `fb0e4712e719d1ab`, build `bfe179d3e90902fd6502a082`; start page, sign-in window and start without a connection fine |
| Work categories on DEV | Five entered by the private script; the 19 others unchanged |

## Not run

- On a real iPhone or iPad, and with VoiceOver: the swipe, the amber block, the four tabs.
- Signed-in pages on DEV: the two people look at them themselves.
- Thai has not been read by a native speaker.
- Anything on PROD.

## Recovery

- Release order: V7, API, website, then the work categories by the private script.
- The website before this one is Hosting version `3c4737a1e713f54d`; the API before this one is image `sha256:56f4ef7b752153811d29f2a774845695fab3f2c4941a7930137447c385677a27`.
- Website back to B8 on the B9 API: works; work categories show among income, unpaid work is not shown, paid work is income.
- API back to B8 on V7: works; the triggers keep paid work right. One case fails with a general error instead of a clear refusal: giving a paid work income a category that is not a work category.
- V7 stays; nothing removes it.

## Open questions

- None for the owner at present.

## Remaining work

- Four unsteady tests were steadied (rates, budgets twice, layout); see whether they stay steady.
- Try it on a real iPhone and iPad and with VoiceOver; have the Thai read.
