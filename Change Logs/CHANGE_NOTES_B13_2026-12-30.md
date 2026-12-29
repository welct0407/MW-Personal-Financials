# Change notes — batch B13, several unpaid work entries marked as paid together, 30 December 2026

## Purpose

Request (owner, 29 December 2026): payment often comes as a lump sum, so add check boxes in "Not Paid Yet" on the Income page, a subtotal of what is ticked on the line of the total, and a way to mark several as paid together. Commit `9a883f9`, on DEV since 29 December 2026, 20:55 UTC. **No database change.** The repository is public, so only "work" is written.

## Changes

- A check box on each unpaid row (own target, 50 px wide and as high as the row; tapping the row still opens it; the swipe is unchanged).
- A subtotal with the count beside the total, same sum rule, wrapping below when too narrow. Nothing moves when the first is ticked.
- A sticky button "Mark as Paid" or "Mark N as Paid", opening a window: the sum, Paid On, Account, one Save. If one of several has no fresh rate, the window says so and Save is off. A single one without a rate opens its own form instead, where the amount is typed.
- When the button would cover the row just ticked, the page scrolls until that row stands above it. Other rows do not move.
- After saving: each entry is its own paid entry, ticks are gone, and a message with one Undo that takes all back. If one was changed on another device meanwhile, it is left out and Undo stays for the rest.
- Ticks live in memory only, go when the page is left, and hold an update while something is ticked. Read only has no boxes; full control acts for the other person; offline the boxes are disabled.

**Decisions:** one account and one day for all; all or none; at most 100 at once; the existing single commands stay.

**API:** new commands `work.pay_all` (`paidOn`, `accountId`, `works` of `workId`, `version`, `accountAmount`, `bahtAmount`) and `work.unpay_all` (`works` of `workId`, `version`) on `/api/commands`. 1 to 100, none twice, no `expectedVersion` (each entry has its version), all or none, idempotent by request id, locked in id order. Answer `{works: [...]}`.

**Documents:** `docs/Solution_Design.md` (status, new B13 section), `README.md` (status).

## Checks

| Command | Result |
| --- | --- |
| Unit tests | 177 passed (local) |
| Database and API tests | 182 passed (local) |
| Browser tests | The changed specs, by area, passed locally |
| Independent test review | No high or medium finding: refusals left nothing behind, groups gave the same stored payments and balance as one by one, and 25 rounds of simultaneous changes had no deadlock. Fixed: Undo after one entry was changed elsewhere; one test made stricter again |
| Design review | One dead end (a single entry without a rate), the covered row, the notes under the subtotal and one Thai wording fixed |
| Browser tests after the fixes | work together, work, layout, updates, rates and forms in Chromium and mobile WebKit; work together on both iPad layouts; layout and work together also with the fonts of GitHub's machines |
| GitHub run [52608886908](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52608886908) on `9a883f9` | Passed: 177 unit, 182 database, 1,094 browser tests at first try, 66 skipped |
| DEV release | API revision `mw-pf-api-dev-00013-msn` (image `sha256:831b30ed60d9b7f19d8db3815844ff24e936db38a9deca689dfd2ddfaaee852e`), then Hosting version `b8856f36aec03741`, build `a6add7e96089aeb16156b243`. Health, refusal without sign-in and from another origin, sign-in window and offline page checked; the plan shows no further change |

## Not run

- A real iPhone or iPad, VoiceOver, and Thai read by a native speaker.
- The new window on DEV with a signed-in person.
- The limit of 100 on the screen, and the fixed order of the locks: no test fails without it, because small tables are read in that order anyway.

## Recovery

- Website first (`node scripts/publish-hosting.mjs rollback b5fe03a8f9315307`), then the API (image `sha256:63cafaf510b125cd2972305ad23e9f33d3f9621d22c4dca7da98c5ee83d94791`). No database change; entries marked paid stay paid as ordinary payments.

## Open questions

- None for the owner at present.

## Remaining work

- None.
