# Change notes — batch B5, adding an expense without a connection, 27 December 2026

## Purpose
Let a person add an expense with no connection. The expense is kept on the device and sent once, when the app is open and online again. Built and tested on temporary databases and browsers, then released to DEV on 27 December 2026, as the owner had asked for once it was finished. Only the website changes: no migration and no API release.

## Changes
- Website, device storage: `apps/pwa/src/device.ts` (IndexedDB wrapper, database `mw-wallet`), `waiting.ts` (states, sending, form data), `waiting-list.ts` (the person's list, tabs, deleting and Undo).
- Website, screens and behaviour: `Waiting.tsx` (Waiting to Send), `offline.tsx` (offline pill and notes), `leaving.tsx` (the sign-out question), and changes to `App.tsx` (opening without waiting for the sign-in), `session.tsx` (sending after each successful load, retry every 30 seconds, Send Now), `EntrySheet.tsx`, `Transactions.tsx`, `TransactionList.tsx`, the figure screens, `Settings.tsx`, `View.tsx`, `wording.ts`, `style.css`, `Icon.tsx`.
- Tests: `tests/unit/waiting.test.ts`, `tests/e2e/offline.spec.ts`, `tests/e2e/sign-in.spec.ts`, and edits to existing browser tests.
- Documents: `docs/Solution_Design.md` (B5 build design; status, batch table, older lines that said nothing is stored on the device), `README.md`, `infrastructure/README.md` (way back of a release).
- Owner decision, 27 December 2026: push B5 to DEV after it is finished. Told to the owner, no objection: only adding an expense works without a connection; unsent expenses stay when the sign-in ended or access was withdrawn; signing out asks and deletes; another person on the device never sees them; sending is tried for at most 8 seconds before the sign-out question; sending only while the app is open; Back from a changed form asks first.
- Measured: starting the app without a connection no longer waits for the sign-in. Before, the outage screen came after about 2 seconds when requests were refused and 20 to 62 seconds when they hung, and an iPhone-like browser stayed on "Connecting" for 200 seconds. After, the expense form is offered after 0.1 to 1.2 seconds offline and about 5.5 seconds when requests hang.

## Checks
| Command | Result |
| --- | --- |
| `npm run check`, `npm run build:prod` | Pass, 94 unit tests |
| `npm run test:db` | 100 passed; 4 new ones pin what sending relies on |
| Browser tests while building | Chromium 111 passed; WebKit iPhone and upright iPad: offline 31 passed each, 2 skipped (service worker offline, Chromium only) |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Independent review (Chase) | No High or Medium. 50 random runs with about 480 expenses over two and three tabs, lost requests and answers, delays, killed pages and sign-outs: none lost, doubled or changed; nothing of one person seen or sent by the other; only the listed fields stored; the version online and back again keeps and then sends what waits. One Low fixed (a slow device now still gets its form data), the rest accepted |
| Design review (Echo) | No must fix; two should fix (result of sending lost behind an open form; false error when the connection returns) and four small points, all fixed |
| GitHub run 52124448278 (c2bf801) | Success, 455 passed, one at the second try. Its cause was in the app: for a moment after a form had closed, the question about unsaved changes still held the next step back. Fixed in `dialogs.tsx`, with a test that fails without the fix in both engines |
| GitHub run 52127321109 (a51abe8, the released commit) | Success, 460 passed at the first try, 24 skipped |

## Not run
- The new screens online with a signed-in person.
- A real iPhone or iPad: opening signed in with flight mode on, an expense surviving a closed app and a restart, one send after the connection returns, after more than an hour (expired token) and after a week, nothing sent while the app is closed.
- Private windows and storage cleared by the system.

## Release to DEV, 27 December 2026
Commit a51abe8, the website only. Database (V4) and API (b541840) stay as they were. PROD and the loan app were not touched.
- Hosting version `a198c0f3877b8bcd`, build `bb6735acaeb0089ca4ebfbf3`, replacing `d04fd688a593f7c0`.
- The Google window opens; the sign-in file is among the files kept for a start without a connection; opened without one and signed out, the site says to connect once. A Terraform plan shows no changes.

## Recovery
`node scripts/publish-hosting.mjs rollback d04fd688a593f7c0`. Going back to an earlier website leaves waiting expenses on the devices, unseen and unsent, until B5 or later is back; say so to both people first. `infrastructure/README.md` holds the steps.

## Open questions
- None for the owner now; PROD is a separate decision.

## Remaining work
The check on a real iPhone and iPad. Next batch: B6, asked for on 27 December 2026.
