# Change notes — batch B15, Income by day, Select All and faster browser tests, 30 December 2026

## Purpose

Request (owner, 30 December 2026): "segment the Income page by date under the current displayed month, similar like Transaction page"; a button or check box to select all unpaid work so it can be received at once; faster tests on GitHub in the way of the loan app. **Website and CI only: no API, database or loan app change.** DEV only. The repository is public, so only "work" is written.

## Changes

- **Paid work under the day it was done** (owner, 30 December 2026; the first two releases of this batch had the day of the payment), any other income under its own day, newest first. The month and its total stay those of the payment. Headings as in Transactions. The amount is green with a plus, as in Transactions, and the row no longer says "Paid" (owner, 30 December 2026, after the first release of this batch); the day of the payment shows only when it is another day ("Paid 29 Dec").
- **Subtotal of each day** in Income and Transactions (owner, 30 December 2026, after the releases above): income and refunds less expenses in baht, green with a plus or red with a minus; transfers, opening balances and corrections do not count. It shows nothing for a day that can go on below "Show More", or where the value in baht of an entry is not known. With a search or a filter it is the sum of what is shown. Not in an account (its currency can be another one) and not in Deleted.
- **Select All** for unpaid work: shown when at least two entries can be ticked together; leaves out those that must be marked alone; at most 100 (the first shown); the full tick only when every row is ticked, otherwise a dash; ticks made by hand on an entry that must be marked alone go with it; shut offline and while updating. The rest is as in B13.
- **Tests marked for where they run:** `@desktop-iphone` (not on the iPads) and `@desktop` (the computer only), by `grepInvert` in `playwright.config.ts`. No mark means every device.
- **Parts by measured time:** `scripts/browser-test-part.ts` and `tests/e2e/seconds.json`; six machines instead of four; a slow package server is left after 90 seconds.
- Each iPad now starts 172 of 328 tests (before 324), the iPhone 327, the computer 328. Four tests are new from the Income work.

**Decided:** a mark is given only to a test that surely does not depend on the screen; the same 153 tests are left out of both iPads, and one of them (an API question) also of the iPhone. **Accepted cost:** a fault that only an iPad shows, in a test about data, could be missed.

**Tests left off the iPads, and why** (they still run on the computer and, but one, on the iPhone, which has the same browser engine): they check data, sending, storage or words, and no size, colour, touch, scrolling, focus or tabs.

| File | About |
| --- | --- |
| `app.spec.ts` | a sign-in, a lost answer, what another device did |
| `budgets.spec.ts`, `with-budgets.spec.ts` | sending, saving, whose figures and budgets they are |
| `dates.spec.ts` | the order of the list and which entries belong to it |
| `forms.spec.ts` | which account or merchant is offered, and what is saved |
| `hosting.spec.ts` | the published headers and the service worker |
| `net-worth.spec.ts` | which figures count, and offline (one test also off the iPhone: it only asks this app's server) |
| `offline.spec.ts`, `opening.spec.ts` | what the device keeps and sends; the saved copy and the sign-in |
| `overview.spec.ts`, `shell.spec.ts` | the time zone and words without a rate; words of a build without settings |
| `rates.spec.ts`, `search.spec.ts` | which rate is taken; what is asked of the server and found |
| `sign-in.spec.ts`, `sorting.spec.ts` | the sign-in kept on the device; one button that is not there offline |
| `transactions.spec.ts`, `view.spec.ts` | amounts and what is saved; whose records they are |
| `work.spec.ts`, `work-together.spec.ts` | which work is paid, in which month and order; which is paid together |

The per-test list is in the batch's working notes, not here.

**Documents:** `docs/Solution_Design.md` (B15 section, status, the CI line), `AGENTS.md` (Checks: marks and the seconds), `README.md` (status, CI line).

## Checks

| Command | Result |
| --- | --- |
| `npm run check` | Passed, 193 unit tests |
| Browser tests of what changed (work and work-together on all four screens; opening, layout and transactions in part) | Passed |
| Review of the logic | No High or Medium. With 130 entries, one added elsewhere meanwhile and two quick taps, exactly the 100 ticked ones were paid. No way found for a test to run on no machine; five tests went back to every device |
| Use and look review | No must; two suggestions taken (the dash, "Worked") |
| GitHub run [52689958084](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52689958084) on `8dd01f7` | Two tests failed, one passed at the second try; both were faults of the tests. One ticked "the first box", now Select All; the other compared the list of categories, which all tests share, while another test added one |
| GitHub run [52691514712](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52691514712) on `ab9e740` | Passed at the first try: 193 unit, 182 database and 933 browser tests, 66 skipped |
| DEV release, 30 December 2026, website only | Hosting version `2ef8c270d32ae7b1`, build `e5cadc749568f9fc1b5910e4`; it replaced `2582bf0ba437f41d` (B14). New text in the live file, sign-in page and start without a connection fine, loan app addresses 200 |

Before (four machines): about 21 minutes in total (computer 11:51, iPhone 20:33 of which 4 minutes one slow download, iPad upright 12:43, on its side 16:56). After (six machines): 8:47 in total (computer 6:25 and 6:35, iPhone 7:33 and 8:20, iPad upright 8:16, on its side 7:36), 45 machine minutes instead of 62.

Green amounts, after the first release: `npm run check` 193 unit tests, and work and work-together on all four screens 161 passed, 3 skipped. GitHub run [52695910486](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52695910486) on `ab4795f` passed at the first try in 10:34 (193 unit, 182 database, 933 browser tests, 66 skipped). On DEV since 30 December 2026: Hosting version `2bebfac0fe12455d`, build `cea18f9ac0e909152c3c8717`; it replaced `2ef8c270d32ae7b1`. The same checks after the release were fine.

Under the day of the work, after the green amounts: `npm run check` 193 unit tests, and work and work-together on all four screens 161 passed, 3 skipped. GitHub run [52702897106](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52702897106) on `627ba2b` passed at the first try in 9:32 (193 unit, 182 database, 933 browser tests, 66 skipped). On DEV since 30 December 2026: Hosting version `098485f4f791ce76`, build `93729987a71aad0fa9924052`; it replaced `2bebfac0fe12455d`. The same checks after the release were fine.

Subtotal of each day: `npm run check` 194 unit tests; on the computer the six files about lists, dates, opening, work, search and Overview 111 passed; on the iPhone and both iPads what depends on the screen 46 passed. GitHub run [52717327450](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52717327450) on `92eef77` passed at the first try in 10:25 (194 unit, 182 database, 937 browser tests, 66 skipped); a run on the commit before it was stopped, because one unit test had to follow what the saved copy keeps. On DEV since 30 December 2026: Hosting version `87564b9f1cc93d5f`, build `1cdafeeba7e6ab23adc2c61c`; it replaced `098485f4f791ce76`. The same checks after the release were fine.

Solid label for the subtotal (owner, 30 December 2026, chosen from a mock-up of three; before, it was a green or red text like the amounts): green or red, grey for 0. `npm run check` 194 unit tests; what depends on the screen, on all four, 146 passed. GitHub run [52731677536](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52731677536) on `4687671` failed: an amount in the billions in large text at 320 px made the label wider than the screen; its text is now smaller there. GitHub run [52734214317](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52734214317) on `dc884f5` passed at the first try in 11:31 (194 unit, 182 database, 937 browser tests, 66 skipped). On DEV since 30 December 2026: Hosting version `dec89ad751b6ee5b`, build `1e68b755ad184212305fffe3`; it replaced `87564b9f1cc93d5f`. The same checks after the release were fine.

New versions on opening (owner, 30 December 2026: follow the loan app): the app asks for a newer build before it shows anything, shows "Updating" and opens in the new build; it waits at most 1 second for the answer and 10 for the build. While it is open it asks every minute instead of every 15. Measured on the build machine with a copy on the device: about 0.1 s until the figures plus the time of the answer (0.15 to 0.45 s from DEV); 1.4 s without an answer; 2.1 s with a new build. `npm run check` 194 unit tests; opening, offline, sign-in and updates on all four screens 221 passed. GitHub run [52746251554](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52746251554) on `be78abc` failed, on something else: a database test looked for the digits of an amount in an answer that also holds random ids; ids are now left out, as in its sister test. In the same run a rate test passed only at the second try, and that was a real fault, older than this change (it also failed on the version before): in the other person's app with full control, after an online rate had come and was then deleted, a form in that currency asked the server for the rates without end (147 times in 1.5 seconds) until it was closed. Each rate that comes is now taken in once. A new test shows it. The pretended server of the old test also left out the list of the other person's app, which made it fail by chance. Not in one's own app. GitHub run [52751956240](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52751956240) on `85cf606` passed at the first try in 9:51 (194 unit, 182 database, 941 browser tests, 72 skipped). On DEV since 30 December 2026: Hosting version `528322c5b035f685`, build `14eff2eb46b0fa132f31c231`; it replaced `dec89ad751b6ee5b`. The same checks after the release were fine.

## Limits

- "Today" and "Yesterday" go by midnight, as in Transactions, while the day of the work changes at 12 noon (B9). So work entered before noon stands under Yesterday once it is paid.
- Not tried on a real iPhone or iPad; Thai not read by a native speaker.
- The seconds are from the first run on six machines and must be renewed when test times change.

## Recovery

- Income page: `node scripts/publish-hosting.mjs rollback 2582bf0ba437f41d` (B14), or `2ef8c270d32ae7b1` for B15 without the green amounts, or `2bebfac0fe12455d` for B15 by the day of the payment, or `098485f4f791ce76` for B15 without the subtotals, or `87564b9f1cc93d5f` for B15 with the subtotals as text, or `dec89ad751b6ee5b` for B15 without new versions on opening. CI: restore the earlier `ci.yml` and `playwright.config.ts`; the tests themselves are unchanged apart from the marks.

## Open questions

- None for the owner at present.

## Remaining work

- None.
