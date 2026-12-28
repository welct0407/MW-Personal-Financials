# Change notes — batch B8, net worth page, loan profit and no estimates, 28 December 2026

## Purpose

Make net worth complete and plain: a page that shows every account, the default account's balance on the card, and the person's unsettled loan profit read from the loan app. Also remove estimates from the website, set the default account inside the account, and show the logo. Released to DEV on 28 December 2026 (below); the database stays at V6.

**No migration is needed.** Nothing in B8 needs V7, and no column is dropped or changed.

## Changes

1. **No more estimates in the website.** No switch, mark, count, filter or Estimates screen. The website always sends `isEstimate: false`. The API keeps every estimate part (`is_estimate`, `transaction.confirm`, `estimateCount`, `show=estimates`) so the B7 website keeps working. Saved estimates keep their amounts and flag. Suggested amounts now come from: the entry's own amounts when editing; the rate of the entry's day (online, or typed, which replaces the online one); the person's last pair only when no rate can be had. An amount is fixed when saved and never recalculated.
2. **Logo** in the top bar (`/icons/icon-192.png`), as in the loan app. It is not a link.
3. **Net worth page** behind the Net Worth card: one row for each account (balance, rate and day, baht value; "No rate. Not included."; archived with a balance counted), one row for loan profit, and a total rounded once. Built from data the website already has.
4. **Default account balance** as a second line on the Net Worth card, in the account's own currency. Later the same day it became the large figure, in colour (below).
5. **Default account inside the account:** a "Default Account" switch on the account's screen, saved at once. The drop-down on Accounts is gone.
6. **Loan profit** in net worth: new `GET /api/loan-profit`. The API reads the loan app's existing partner list on its DEV command service with the person's own token, and keeps only that person's unsettled profit (earned minus completed settlements, rounded once to satang). In the other person's app (read only and full control) it shows that person's own figure, as for any user. Answers: `ok`, `none`, `off`, or 503 `loan_unavailable`; the website then says "Loan profit unavailable. Not included." and offers Try Again. When the loan app refuses the caller while they look at the other person's app, that is 503 too, because it says nothing about that person.

**Files changed (documents):** `docs/Solution_Design.md` (new B8 section, status, "Later", order of suggestions, Estimates and default account lines), `README.md`, `AGENTS.md` (the one link), `infrastructure/README.md` (the second outgoing call, switching it off, `terraform test`).

## What was decided and why

- **Estimates removed from the website only** (owner): the B7 website must keep working on the B8 API, so the API and column stay. They can go in a later batch.
- **Net worth page without an API change:** the website already holds each account's balance, baht value and rate day.
- **Default inside the account** saves at once with the person's version, so one Save never means two commands that can half succeed.
- **Loan profit, DEV only (owner, 28 December 2026):**
  - The loan app is unchanged and no database link is made. The wallet API sends one fixed GET to one configured address, with no `Origin` header, 4 seconds, no redirects, at most 65,536 bytes.
  - Only the person's own number is kept. Nothing is stored; the log holds an outcome word and a status.
  - The loan app's answer holds more than that (other fields, the other partner's figures). They pass through the memory of one request and are dropped. A narrower loan app route returning only the caller's own figure is recommended before PROD (not decided).
  - The other person's app includes that person's own loan profit (owner, the same day). The row is chosen by the viewed person's email from the wallet's own user table, never by an address from the request.
  - Off unless `LOAN_READ_ORIGIN` is set; DEV accepts only the loan app's DEV address, PROD any value refused, tests only a loopback address. It is switched on only at release, after GitHub's full check. PROD needs a new decision.

## Checks

| Command | Result |
| --- | --- |
| `npm run check` | 145 unit tests passed |
| `npm run test:db` | 142 database tests passed |
| Browser tests | The affected specs passed in Chromium and iPhone WebKit; the rest is left to GitHub |
| B7 website on the B8 API | Passed |
| GitHub run 52233663226 on 9867e8c, the released code | Passed in 11 minutes: 755 browser tests, two more on their second try, 27 skipped by design; 145 unit and 142 database tests |

## Release to DEV, 28 December 2026

Source `9867e8cc0345e15ad1f3ba4435161ab634ceb629`, after its GitHub run was green.

| Step | Result |
| --- | --- |
| API | Revision `mw-pf-api-dev-00006-gdd`, image `sha256:2e0f822604ede6eb9423e30fd272584d379dd577546587d34cc5cd36526b2edb`. The plan changed the image and added `LOAN_READ_ORIGIN`, nothing else; a plan afterwards shows no changes. `/api/loan-profit` without sign-in: 401; another origin: 403 |
| Website | Hosting version `15e5a894b743d00d`, build `52fbcf43f3bcab7d610c40bd`; replaced `d88e11c14aebf121` |
| Checked online | Start screen, Google sign-in window opens, start without a connection, licences. The loan app's two addresses answer. No service warnings besides these refusals |

Not checked online: the new screens and the first answer of the loan app with a signed-in person.

## Correction of the loan address, 28 December 2026

**What happened:** the owner tried B8 on DEV and the card said "Loan profit unavailable". The log showed three reads refused with 404. The wallet asked the loan app's reading service (`mw-credit-app-read-dev`), which has no `/api/management` pages; they are on its command service (`mw-credit-app-command-dev`). No figure was wrong, and nothing was stored.

**Why it was missed:** before the release the reading service was only asked without sign-in. It answers 401 for every address, also for ones it does not have. The tests use a loopback fake.

**Change:** the one accepted address is now the command service's. The reading service is refused. The request, what is kept and what is logged are the same. That service also takes the loan app's changes; the wallet only ever sends it this one GET.

**Proved before the change:** the wallet's own reading code, with the loan app's DEV test account, got 404 from the reading service and `ok` from the command service (0.3 to 1.5 seconds; one page, every figure readable). Only shapes were printed, no figures.

**Released to DEV, 28 December 2026:** GitHub run 52236504482 on `39ce90d327e2350691d3f45bddead2e2a882ee93` passed (756 browser tests, one more on its second try, 27 skipped by design; 145 unit and 142 database tests). API revision `mw-pf-api-dev-00007-rzf`, image `sha256:56f4ef7b752153811d29f2a774845695fab3f2c4941a7930137447c385677a27`; the plan changed the image and `LOAN_READ_ORIGIN` only, and a plan afterwards shows no changes. The website is unchanged. Not checked online: the card with a signed-in person.

## CI change of 28 December 2026 (commit 33fff83)

The browser tests now run as four parallel jobs (desktop Chromium, iPhone WebKit, upright iPad, sideways iPad), each with its own throwaway database and only the browser it needs. One machine had run them one after another, about 28 of 30 minutes. A full run now takes about 11 minutes. Run 52217188655 was green: 689 passed, 27 skipped.

## Two figures on the card, 28 December 2026

At the owner's request, in two steps the same day, the card on Overview holds two figures: the default account's balance, large, green above zero and red below; and the net worth, smaller, in black. All notes left the card and stay on the page behind it. The word "Incomplete" stands under the net worth when an account has no rate or the loan profit cannot be loaded, so the figure never looks right when it is not. Website only.

Chosen while building, told to the owner: zero is black; a default account in another currency shows no baht value; Try Again and Add Rate are only on the page; "Loading" stands beside the net worth until the loan app has answered; without a default account the net worth is the large figure, also without notes.

Checked locally: `npm run check` (148 unit tests); net worth, budget and rate tests in Chromium; net worth, budget, layout and view tests and the changed rate test in iPhone WebKit; pictures in both languages. Two unsteady tests now wait for what they depend on: the default account test for the saving, the offline test for the entry to stand once.

**Released to DEV, 28 December 2026:** GitHub run 52240641654 on `3744883a16fbfe59685bee7781e92e8580d4f066` passed (759 browser tests, two more on their second try, 27 skipped by design; 148 unit and 142 database tests). Hosting version `3c4737a1e713f54d`, build `297ee985424a8c3db5603382`; replaced `15e5a894b743d00d`. The API stays at 39ce90d: nothing it does has changed since. Checked online: start screen, Google sign-in window, start without a connection, licences. Not checked online: the card with a signed-in person.

The DEV log shows that since the corrected address every read of the loan profit was answered with 200, in 0.1 to 0.2 seconds.

## Browser tests only when they can tell something, 28 December 2026

The owner asked why the browser tests ran for the loan address, which they never use, and decided to leave them out of such checks. A new job `scope` in the workflow runs `scripts/browser-tests-needed.ts`. It compares the commit with the last one whose check passed and leaves the browser tests out only when every changed file is on a short list of files that no browser test loads or runs. Everything else, and any doubt, runs them all. The other jobs always run. `all_tests` in a manual start runs everything.

The loan address moved from `services/lib/config.ts` to `services/lib/loan-address.ts`, because the browser tests do start the server with its settings file.

## Not run

- The new screens with a signed-in person.
- A real iPhone: the logo and the net worth page.
- The remaining browser projects locally; GitHub runs them.
- Anything on PROD, which does not exist.

## Recovery

- No migration, so nothing to undo in the database.
- Switch the loan read off: remove `loan_read_origin` from `app/dev.tfvars` and apply; the plan changes the API service only. The website then shows no loan row.
- API back to B7: the B8 website says that the loan profit is unavailable; everything else works. Website back to B7: estimates and the Accounts drop-down return; nothing stored changes.

## Open questions

- Whether the loan app gets a narrow route for the caller's own figure before PROD (recommended, not decided).
- A decision for PROD use of the loan read.

## Remaining work

- Steady the browser test in `rates.spec.ts` that needed a second try: it looks for "Getting the rate…" and can come too late, after the app's 5 second wait. It is not a fault of the app. The same for `budgets.spec.ts` (back from a category: it steps back before the step forward has taken effect) and `layout.spec.ts` (the logo is measured while the layout changes).
- Later: drop the estimate parts of the API once no B7 website is in use.
