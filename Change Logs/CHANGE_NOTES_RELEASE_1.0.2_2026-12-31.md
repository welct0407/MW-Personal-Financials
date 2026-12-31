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

## Going back

Website and API of 1.0.1, in any order. The account can be archived in the app.
