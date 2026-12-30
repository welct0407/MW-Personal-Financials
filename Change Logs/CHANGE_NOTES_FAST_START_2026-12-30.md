# Change notes — the DEV server stays awake and starts faster, 30 December 2026

## Purpose

Owner, 30 December 2026: the "Connecting" page shows too long, the loan app does not have this; find the cause by checking. Then approved for DEV: the existing monitoring calls the wallet too, and requests get in as soon as the server is ready. Later that day: what need not be shared moves from the loan app's repository to this one.

## Cause (measured, DEV logs of 27 to 30 December 2026)

- Cloud Run stops an idle copy, and nothing called this API between uses. From the first request to the last of the first three answers: median 4.8 s over 36 launches with a new copy, 0.16 s over 117 with a running one (launches and reloads together).
- A new copy listened after 1.5 s (median of 91), but got requests only after 3.2 s, because its health was looked at every 3 seconds.
- The loan app's server has the same setting (minimum 0), but the resource monitor calls it every 2 minutes. It started once in that time.

## Changes

- `infrastructure/app/main.tf`: the start-up check looks every second (before: every 3), still for one minute.
- `infrastructure/app/main.tf`: Cloud Scheduler job `mw-pf-api-dev-keep-awake` calls `/health` every 2 minutes, without data or sign-in. About 10 US cents a month. From 02:36 to 03:38 UTC the loan app's resource monitor did this; its script is as before again.
- `infrastructure/dns` (new root, own state): the two records of `dev-wallet.mw-credit.com`, imported from the loan app's `development-dns` state. Only their comments changed.
- The two addresses in the shared sign-in list stay in MW-Credit-App, because that list can only have one owner. Merged there: [pull request 533](https://github.com/welct0407/MW-Credit-App/pull/533).

No change of the website, the API code or the database.

## Checks

| Check | Result |
| --- | --- |
| GitHub run [52663764497](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52663764497) on `c351421` | Passed; browser tests left out by rule, only settings changed |
| GitHub run [52670265779](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52670265779) on `aa41fd0` (own timer and records) | Passed, with all browser tests |
| Own records | Plan after the import: comments only; then no change. The loan app's plan: no change. Both addresses kept answering |
| Own timer, on since 03:37 UTC | `/health` answered 200 in 2 ms |
| Applied 02:36 UTC | Revision `mw-pf-api-dev-00014-8q9`, same image; one update, no further change in the plan |
| Start of the new copy | Ready after 2.2 s (one start; before: median 3.2 s) |
| First requests after 31 minutes without use | The same copy answered in 2 to 3 ms (before: about 3 s of waiting for a new copy) |
| First signed-in launch on the new copy | 1.6 s, the next ones 0.06 s |

## Known limits

- The first signed-in request on a new copy still takes about 1.5 s (loading Google's library, the link to the database). That happens after a release or when Google replaces a copy.
- The sign-in in the browser comes before the first request and is not part of these times.

## Not measured

- A signed-in launch after a long quiet spell, how those 1.5 s are divided, and the sign-in on a real phone.

## Recovery

- Set the two values of `startup_probe` back and apply. Take the job out of `main.tf` and apply, and the server sleeps again.
