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
| GitHub run [52785261244](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52785261244) on `aebe188` | Failed on the iPhone: with its new icon the loan row in Net Worth took a second line while loading. The spinner now stands in the icon's place. A logo test read the picture too early; it waits now |
| GitHub run [52788261553](https://github.com/welct0407/MW-Personal-Financials/actions/runs/52788261553) on `eba11c3` | Passed at the first try: 197 unit, 183 database and 961 browser tests, 72 skipped |

Not tried: a real iPhone or iPad, VoiceOver, and a WebP picture in Safari.

## What is online

DEV first, then PROD, both from `eba11c3`, each step from its reviewed plan.

| Part | DEV | PROD |
| --- | --- | --- |
| API image | `sha256:c8e85be5c9230b0cc4f3468b95361d9216bea0556fac7d54750d5f9439485e09`; before it `sha256:12b3f79f42cef2e6a9cb09ee12cfbb3a3e76b43a62ae8085c31bcae939dc7a82` | the same two |
| Database | V8 | V8; backup of the shared server before it `1798647815094`, successful |
| Website | Hosting version `8f118514c7f4a93a`, build `22dfa31636e43890cfade2f7`; before it `528322c5b035f685` | Hosting version `2e14aa75a61d6ed2`, build `8f579c44c58434c046d5125f`; before it `ee5addb59190e992` |
| Data | Four bank accounts added, each with its logo, no transaction | The four bank accounts have their logo |

Checked in both: health 200 with the commit, the sign-in page with 1.0.1, the stored logos equal to the prepared ones. The log has no warning but four answers 404 in PROD, to an outside visitor asking the API's bare address for `/` and `/favicon.ico`. The loan app answers 200 at both addresses. The signed-in screens online were not looked at.

## Going back

Website first, then the API image before it: the 1.0.0 API refuses a logo. V8 stays; 1.0.0 works on it.
