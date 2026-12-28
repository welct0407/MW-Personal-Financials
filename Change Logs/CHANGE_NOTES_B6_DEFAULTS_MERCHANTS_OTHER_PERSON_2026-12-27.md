# Change notes — batch B6, default account, merchants, category order and the other person's app, 27 December 2026

## Purpose

Make the daily entry shorter (default account, five categories and a window for the rest, a merchant, a note with several lines), let each person order their own categories, let income be added without a connection, and let the super user open the other person's app, read only or with full control. Released to DEV on 28 December 2026 (below). The sources are the batch design and Echo's screen page; where they differ from the code, the code is described.

## Changes

**What changes for the user**

- Two wide buttons, Expense and Income, in a row above the tabs Overview, Transactions and More. They stay on every own screen, except where another person's accounts are managed, and work offline.
- More is the third tab: Budgets, Accounts, Transfer, Settings and, for the super user, the other person's app. A wide browser (from 1051 px) has no More; the same screens are in the sidebar.
- Default account: set on Accounts; it starts a new expense, income and the "from" of a transfer. Hidden with one open account.
- Merchant on expenses: pick from often-used names or add a new one. Names are kept on the device and deleted at sign-out.
- Category: the first five of the person's own order, then a sheet with the rest.
- Note: several lines, still 200 characters; lists show the first line.
- Refunds can no longer be added. Saved refunds stay and can be edited and deleted.
- Own order of the categories: Edit on Categories, drag by the handle or use Move to Top, Up, Down, Bottom. Each person has their own order.
- No wide Save on any form; Save is in the bar.
- Income can be added without a connection, like an expense.
- A double tap on a button no longer reaches the sheet or question it opens.
- The super user opens the other person's app, asked each time: Read Only (black strip, Exit in place of the two buttons) or Full Control (yellow strip, a band "For <name>" on every form, the name in every message). Both keep the super user's own language.
- In full control a transaction added, changed or deleted by the super user carries "Added by", "Changed by" or "Deleted by" in the history of both people. Nothing is added to the other person's Settings; the sentence "Only you can change your transactions." is gone from the notice there.

**Data (V5, `database/migrations/V5__defaults_merchants_order.sql`)**

- `users.default_account_id`, `transactions.merchant`, table `category_orders`, `budgets.updated_by`, `audit_log.for_user_id`.
- `app.acting_for()` and new bodies for `app.person()`, `app.writer()`, `app.super_writer()` and `app.write_audit()`; unchanged in behaviour when `app.act_user_id` is not set.
- Additive, owner-role guard, 5 second lock limit, can be repeated.

**API**

- `settings.update` takes `defaultAccountId`; `categoryOrder.set` is new; `transaction.update` takes `merchant`; `GET /api/merchants`; `/api/categories` adds `order`; `/api/session` adds `user.defaultAccountId`; rows of `/api/transactions` carry `merchant`, `enteredBy` and `changedBy`.
- `POST /api/commands?for=<userId>`: a super user acts for another active person; the audit row holds the actor and the person acted for; replays by the other person answer 409 `request_id_reused`.
- `GET /api/session?as=<id>` is new; `/api/merchants` and `/api/rate-hint` accept `as`.
- New refusals are 400 `invalid_request` on `defaultAccountId`, `merchant`, `note`, `categoryIds` and `kind`.

**Checks on GitHub**

- The browser job may take 60 minutes instead of 30, because there are about half as many tests again.

**Documents**

- `docs/Solution_Design.md`: new "B6 build design"; the rule that nobody can write for another person is replaced by "Acting for another person"; refunds, offline scope, tables, the notice text, status.
- `README.md`, `database/README.md`: V5 and status.

**Owner decisions, 27 December 2026**

- Bar with two wide buttons above the tabs.
- Income works offline.
- The super user's own language while in the other person's app.
- Read only or full control is asked each time.
- Changes are shown in the history only; nothing in the other person's Settings.

## Checks

| Command | Result |
| --- | --- |
| `npm run check` | Passed on the final tree, 135 unit tests. `build:prod` passed on 2ba832f |
| `npm run test:db` | 124 passed on 2ba832f; no server or database file changed after it. The API tests of B5 also pass on V5 |
| Browser tests, local | Chromium 170 passed on the final tree. WebKit: complete before the last fix (addresses, below), then only what had failed; GitHub runs the final code |
| B5 website on the B6 server; update from B5 with a waiting expense | 122 passed; the expense is kept and sent once |
| `npm audit` | 0 vulnerabilities |
| Independent review (Chase) | Server: no defects. Website: random walks with cut connections, 205 saves in full control, no wrong owner or actor, no doubles, nothing of the other person on the device. Two points, both fixed (focus lost on a double tap; a test that depended on others) |
| Design review (Echo) | Nothing that had to be fixed first; ten smaller points, all settled |
| GitHub run 52170551771 on 2ba832f | Failed: 649 passed, 7 failed, 24 skipped, from the three causes under "After the first GitHub run" |
| GitHub run 52195800848 on 1eb5c55, the released code | Passed: 656 browser tests, 24 skipped by design, none repeated; 135 unit and 124 database tests |

## After the first GitHub run

- **Titles at the largest text, 320 px:** GitHub's font is wider, and "Categories" was cut beside its button. Bar titles now follow the width of a small phone.
- **Scrolling at the edge while sorting:** it moved a fixed distance per drawn picture, so it was slow on a slow screen. It now goes by time, 840 px a second at the edge.
- **A test pressed Cancel within the half second in which the app ignores a double tap.** All tests that press in a sheet now wait for that moment, through one helper.
- **Found on the way:** a wrong address opened again before the app had heard of its correction stayed in the address bar. It is now corrected every time.

## Not run

- On a real iPhone and iPad: the bar and tabs, the keypad above Save, dragging, and VoiceOver.
- Anything on PROD, which does not exist.

## Known

- The browser test "the app is closed after a request arrived and before its answer" can fail in WebKit under heavy load (4 of 260 runs). In those runs the test browser had lost all storage of the page, `localStorage` and IndexedDB together; the app had not signed out. Why is not known. The test is not weakened.
- WebKit once answered a reload in `forms.spec.ts` with "internal error", and twice in 84 repeats; 0 in 170 since the test waits for the screen first. The cause is not known.
- At 320 px in WebKit the thin line between Merchant and Account can be missing. To be looked at on a real iPhone.

## Recovery

- Release order: V5, then the API, then the website. The B6 website with the B5 API is not supported.
- Website back to B5: the new screens and the other person's app go; waiting incomes on a device stay unsent and unseen until B6 is back.
- API back to B5 with V5 in place: full control, merchants and the order are gone; nothing else changes. The B5 website never sets `for`.
- V5 is never undone; the columns are unused by B5.

## Open questions

- Whether "Manage <name>'s Accounts" stays in Settings; Echo recommends removing it, the code still has it.
- Until a person picks a default account, a new entry starts with the last account used [R].
- The mark covers transactions only in the design; the code also shows "changed by" on budgets.

## Release to DEV, 28 December 2026

Source `1eb5c55820bd276a4bd5f1ee69eee9c4a0cdff6f`, after its GitHub run was green.

| Step | Result |
| --- | --- |
| Database | `personal_financials_dev` from V4 to V5. All stored rows, grants and triggers of the tables before it are unchanged |
| API | Revision `mw-pf-api-dev-00004-zjm`, image `sha256:b9793bce884eda12a3142cdafee271474eafb62b24e7585e1cc5d1e7b44d1f6a`. The plan changed the image only; a plan afterwards shows no changes. No sign-in: 401, also for `for`; another origin: 403 |
| Website | Hosting version `9532a92b9ab99804`, build `5020b4e0d1e3aac80c6d8340`; replaced `a198c0f3877b8bcd` |
| Checked online | Start screen, Google sign-in window opens, start without a connection, licences. The loan app's two addresses answer. No service warnings besides these refusals |

Not checked online: the new screens with a signed-in person.
