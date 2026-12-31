# Change notes — release 1.0.2, one more account, 31 December 2026

## Purpose

Owner, 31 December 2026: a new account for a safe, with a proper icon, on DEV and PROD, as 1.0.2.

## Contents

- **Data, by a private script outside Git:** one account of the type cash, in baht, without a balance or a transaction. Its icon is our own drawing of a safe, kept with the account like any logo.
- **Code:** the version number. The app and the API are otherwise those of 1.0.1; no migration (V8).
- **Tests:** the super user test in `tests/db/transactions.test.ts` no longer fails when another test file renames a shared category at the same moment, as it did once on `main` after 1.0.1.

## Checks

| Check | Result |
| --- | --- |
| `npm run check` | Passed, 197 unit tests |
| Database tests | 183 passed |
| GitHub run [52887927635](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52887927635) on `c9d51b8` | Passed at the first try: 197 unit, 183 database and 961 browser tests, 72 skipped |

## What is online

DEV first, then PROD, both from `c9d51b8`, each step from its reviewed plan.

| Part | DEV | PROD |
| --- | --- | --- |
| API image | `sha256:e3705be48d3c99205bb199eb705d7442d55fcc46eabe4b43c12340cd396c6e2f`; before it `sha256:c8e85be5c9230b0cc4f3468b95361d9216bea0556fac7d54750d5f9439485e09` | the same two |
| Database | V8, unchanged | V8, unchanged; backup of the shared server before the new account `1798685402850`, successful |
| Website | Hosting version `b26ec266069bf143`, build `54fa2dbe42d3949eee22877a`; before it `8f118514c7f4a93a` | Hosting version `b07eed59eb26e4ea`, build `54f769af388f436839a60c17`; before it `2e14aa75a61d6ed2` |
| Data | One account added | One account added |

Checked in both: health 200 with the commit, the sign-in page with 1.0.2, the new account with its icon, no warning in the log. The loan app answers 200 at both addresses. The signed-in screens online were not looked at.

## Going back

Website and API of 1.0.1, in any order. The account can be archived in the app.
