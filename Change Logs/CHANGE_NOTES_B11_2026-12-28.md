# Change notes — batch B11, automatic updates, glass buttons, day headings and language, 28 December 2026

## Purpose

Five owner points. Built in the working tree on top of B10; not committed and not online. **Website only: no database, API or loan app change.** The repository is public, so only "work" is written.

## Changes

1. **Language in the other person's app.** Settings there ends with a row "Your Language" (read only and full control, also offline). It changes only what the viewer sees, is kept in memory per person and never sent or stored. Own language is back on leaving.
2. **Updates apply by themselves.** The update card and its texts are gone. The app looks on opening, on return and every 15 minutes while open, and applies a ready build once nothing holds it up. What holds it (`apps/pwa/src/holds.ts`, one register): an open window or form, an unanswered or retryable save, an unsaved order, the sign-in window, signing out and the other person's app always; Undo always for its first 5 minutes, then only while the person is there; a narrowed list, an open swipe, a finger down and 5 seconds after a touch only while the person is there. One reload per build at most (recorded on the page's history entry; if that fails, no reload). The first install never reloads. The service worker keeps the previous build's files so a tab still on it does not lose a file.
3. **Net worth window:** the loan group is titled "Loan Business".
4. **Day headings** in Transactions are 20 px and bold; the same in an account, a category and Deleted.
5. **Glass Expense and Work buttons:** 78 % colour in light and 82 % in dark with blur, light rim, bright top and bottom edges, a soft press; white text at least 4.5:1; solid for more contrast, reduced transparency, no blur support and forced colours.

**Decided on the way:** every touch is heard so an iPhone shows `:active`; the Exit button of the read-only app keeps its solid look; no new explaining texts.

**Files:** `apps/pwa/src/` (new `holds.ts`, `update.ts` replacing `usePwaUpdate.ts`, `Undo.tsx`; changes in `App.tsx`, `Other.tsx`, `Settings.tsx`, `language.tsx`, `session.tsx`, `dialogs.tsx`, `Screens.tsx`, `Income.tsx`, `Worth.tsx`, `TransactionList.tsx`, styles, tokens and wording), `apps/pwa/pwa/sw.js`. **Documents:** `docs/Solution_Design.md` (new B11 section), `README.md`.

**Owner decisions, 28 December 2026:** the five points; "only what I see" for the language; automatic updates.

## Checks

| Command | Result |
| --- | --- |
| Local, before the commit | `npm run check`: 170 unit tests passed. work, updates, view, transactions, offline: Chromium 121 passed; mobile WebKit 109 passed, 12 skipped (the update tests run in Chromium, because WebKit here does not always send the cookie that picks the build). layout and work with GitHub's fonts: 35 and 34 passed, 1 skipped |
| White text on the glass, measured over pure white | Lowest 4.54:1 (indigo, dark, WebKit) |
| Independent review | Code: nothing high or medium; three low. Look: no must-fix. Made: stronger glass, "Your Language" as the last row, Undo kept for 5 minutes, the spoken line emptied after a change of language. Left: an open swipe closes when an update applies behind another app |
| GitHub run | To be filled in after the run |
| DEV release | To be filled in after the run |

## Not run

- Nothing is claimed as passed here. Not tried: a real iPhone or iPad, VoiceOver, Safari, and Thai read by a native speaker.

## Recovery

- Website only; go back to B10 by publishing it again. The update card returns. Nothing stored changes.

## Open questions

- None for the owner at present.

## Remaining work

- Fill in the review, GitHub run and release after the run.
