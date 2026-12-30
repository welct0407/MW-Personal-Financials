# Change notes — release 1.0.1, account logos, 30 December 2026

## Purpose

Owner, 30 December 2026, for 1.0.1 on DEV and PROD: a round logo for each account, an upload for each account, a picture of cash for cash accounts, and one person's bank accounts from PROD on DEV, "just account master".

## Contents

- **Database:** `V8__account_logos.sql` adds `accounts.logo`. It only adds.
- **API:** the logo comes with the account and can be set or removed with it; the picture itself is checked.
- **Website:** round logos in Accounts, the account and Net Worth; Choose Picture and Remove Picture in Add and Edit Account; a drawn picture for each type without a logo. The rows of the loan business in Net Worth get a round icon, to line up. Leaving the file chooser without a file no longer closes the form.
- **Data, by a private script outside Git:** the logos of the bank accounts, and on DEV those accounts themselves (name, type and currency; no balance and no transaction). No bank logo is in this repository.

Design: [Account logos](../docs/Solution_Design.md#account-logos-release-101).

## Checks

| Check | Result |
| --- | --- |
| `npm run check` | Passed, 197 unit tests |
| Database tests of the changed parts | 96 passed |
| `scripts/live-database.test.sh`: V8 on V7 data, PROD from nothing to V8 | All passed |
| Browser tests of the changed parts, computer and iPhone | Passed; the logo tests on both iPads too |

Not tried: a real iPhone or iPad, VoiceOver, and a WebP picture in Safari.

## Going back

Website first, then the API image before it: the 1.0.0 API refuses a logo. V8 stays; 1.0.0 works on it.
