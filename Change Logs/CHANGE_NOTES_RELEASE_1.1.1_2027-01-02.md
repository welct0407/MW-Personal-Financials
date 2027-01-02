# Change notes — release 1.1.1, the gold price in another person's app, 2 January 2027

## Purpose

The owner saw "No price. Not included." beside gold on DEV. The gold had been added in the other person's app with full control. The app asked for the daily price by itself only when the signed-in person had gold of their own, so nobody had asked yet. The association's address worked.

## Contents

Website only: opening another person's app in which there is gold, read only or with full control, asks for the price as one's own app does, at most every ten minutes. No change to the database or to the API's code.

The tests of 1.1.0 missed it because they share one database, in which another test had already stored the price. Two new tests begin without any price; they fail on 1.1.0.

## Checks

| Check | Result |
| --- | --- |
| `npm run check` | Passed |
| The new tests and those of another person's app, computer and iPhone | 18 passed |
| GitHub run [53206937582](https://github.com/welct0407/MW-Personal-Financials/actions/runs/53206937582) on `2fada04` | Passed at the first try: 206 unit, 198 database and 1,031 browser tests, 72 skipped |

## What is online

Only DEV, from `2fada04`; its database stays at V9. PROD stays at 1.0.3 and V8.

| Part | DEV |
| --- | --- |
| API image (same code, new version) | `sha256:2d0408f266f81ed4f60886b76cad3ec1aaf86955079bd55982ba0c3e7cfb2895`; before it `sha256:888796e8a9c08c3a6f345b455d80bde0ca8a5ffb96ba95d6c9118a31604a0bac` |
| Website | Hosting version `149441a119be3814`, build `0f07f7b7e3fa29fc63119187`; before it `d2a00e694dff0d2a` |

Checked: health 200 with the commit, the sign-in page with 1.1.1, no warning in the log, the loan app's DEV address 200. The signed-in screen online was not looked at.

## Going back

The website of 1.1.0.
