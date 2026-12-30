# Change notes — batch B14, the app opens at once with its saved copy, 30 December 2026

## Purpose

Request (owner, 30 December 2026): "why Loan app opens immediately? can we have the same?" The proposal was approved: the last figures at once with a small "Updating" sign; expense and income can be added at once, other changes after the sign-in is confirmed; the copy goes on signing out; older than 24 hours is not shown; the same for both people; nothing of the other person's app is saved. **Website only: no API, database or loan app change.** DEV only. The repository is public, so only "work" is written.

## Changes and decisions

- The form record on the device gets an optional `copy` (same database, store and key; version 1 unchanged). The older website ignores and drops it.
- The app opens from the copy when it is the same person the sign-in remembers, in the right format and under 24 hours old; else as before.
- "Updating" in the top bar until the first load, but only when that takes longer than a second (on a phone beside a word button only the turning ring); "Offline" with the time when there is no answer for 15 seconds or no connection.
- Controls stay in place but are switched off until the first load; Transfer and a tapped transaction say "Available in a moment". Categories and Exchange Rates can be opened to look. Expense, income and work can be added at once and are sent after the same person is confirmed.
- Net worth card: "Loading" and "Incomplete" stand beside the name, so the card keeps its size, and the amount is grey until the loan part is known. The net worth page no longer has its loading sentence; the Loan Business row says it.
- Income: the first loader stands where Not Paid Yet will be.
- A removal of the record at sign-out that fails is tried a second time at once, and again at the next start.
- Differences from the design: notes, who changed something and the baht values of transactions are not kept; controls stay in place, switched off.
- Measured (Chromium, sign-in held 1 s, API 0.2 s): figures after 96 ms with a copy, 1,245 ms without.

## What is on the device, and what is not

- **Kept:** the person's name, currency, language and version; the other person's display name; currencies; own accounts with balances and baht values; categories and order; net worth of the accounts; the current month's totals by category; the first 50 transactions (amounts, days, merchants, category, account lines).
- **Not kept:** notes, who entered or changed something, transactions' baht values, email, token, rates (the form part has them), loan figures, budgets, the Income page, other months, searches, filters, deleted entries, anything of the other person's app.
- **Risk, plainly:** these figures are in plain form in the browser's storage. Anyone who can open the phone's browser profile or read its storage can read them without signing in. The phone's lock is the only protection.

## When it is deleted

- On signing out, when the sign-in ends or access is withdrawn, and when the sign-in says another person or nobody (the whole record).
- At opening: older than 24 hours, from the future, damaged or of another format (the copy only; the forms stay).
- It is written only by one's own session, never from the other person's app.

## What can be done before the first load

- Look at everything in the copy, and at Categories and Exchange Rates; add an expense, income or work.
- Switched off: edit, delete, transfer, mark as paid, changes of accounts, categories, settings and rates, the other person's app, search, filters, "more" and deleted.

## Files

`apps/pwa/src/` — `waiting.ts` (copy, `usableCopy`, `keepCopy`, `dropCopy`), new `remembered.ts` and `sign-in.ts` (`rememberedBy`), `App.tsx`, `session.tsx`, `offline.tsx`, `wording.ts`, and the screens that show or switch off by the new state. Tests: `tests/e2e/opening.spec.ts` and `tests/e2e/copy.ts`. **Documents:** `docs/Solution_Design.md` (B14 section, device storage and offline sentences), `README.md` (status).

## Checks

| Command | Result |
| --- | --- |
| `npm run check` | Passed, 185 unit tests |
| Browser tests of what changed, Chromium and mobile WebKit; `opening` also on both iPad sizes and with GitHub's fonts | Passed |
| Real Google build with a made-up remembered person and held answers | Figures before Google's first answer; a renamed key fails the tests |
| Safety review | No High or Medium. No frame with another person's figures; late writes after a sign-out or a switch of person change nothing; an entry added before the sign-in, over a reload and in two tabs, was saved once; 20 kinds of damaged copy opened without an error. One Low fixed (failed removal), one kept: accounts and list in the copy can be 2 seconds apart |
| Use and look review | No must; five suggestions taken, among them the one-second wait of "Updating" and the grey net worth |
| GitHub run [52681050186](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52681050186) on `fa1ac63` | Passed at the first try: 185 unit, 182 database and 1,230 browser tests, 66 skipped |
| DEV release, 30 December 2026, website only | Hosting version `2582bf0ba437f41d`, build `d80d5d05a9f651c11cd631c1`; it replaced `b8856f36aec03741` (B13). New text in the live file, sign-in page and start without a connection fine, loan app addresses 200 |

## Limits

- Figures lie on the phone for up to 24 hours after the last load, and on disk until the next sign-out or load.
- Without a remembered sign-in (private window, first launch) nothing opens early.
- Without a connection the card says "Incomplete" also for a person without a loan part, because nothing about loans is kept.
- Not tried on a real iPhone or iPad or with a real Google sign-in, and Thai not read by a native speaker.

## Recovery

- Website only: `node scripts/publish-hosting.mjs rollback b8856f36aec03741`. It ignores `copy` and drops it at its first write. Nothing else changes.

## Open questions

- None for the owner at present.

## Remaining work

- None.
