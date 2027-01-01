# Change notes — release 1.0.3, the loan app's icon in Net Worth, 1 January 2027

## Purpose

Owner, 1 January 2027: in Net Worth, for both people, "Loan profit not yet settled" gets the icon of the loan app, PROD's in PROD and DEV's in DEV. The same day: "Owed by the loan business" too.

## Contents

- **Website:** `loan.png` in `apps/pwa/pwa/icons` (DEV) and `icons-prod` (PROD), made from the loan app's own 512 px icon of that environment: round, 144 px. Each build carries its own, the publishing script checks it, and it is there offline too. The spinner still stands in its place while the figure loads.
- **Tests:** three browser tests took the first of the month or yesterday for another day or the same month, and failed on 1 January. They hold on every day now; the app was right.
- The API changes only its version number. No migration (V8), no data.

## Checks

| Check | Result |
| --- | --- |
| `npm run check` | Passed, 197 unit tests |
| Browser tests of Net Worth and of opening the app, computer and iPhone | Passed |

## Going back

Website and API of 1.0.2, in any order.
