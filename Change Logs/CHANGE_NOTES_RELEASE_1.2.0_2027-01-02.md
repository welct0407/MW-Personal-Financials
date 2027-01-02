# Change notes — release 1.2.0, gold's gain in Net Worth and clearer buttons, 2 January 2027

## Purpose

Owner, 2 January 2027: show the profit or loss of gold as coloured text on the Net Worth page, on the gold account only, and make the colours of Expense and Work easier to tell apart. Mock-ups were shown; the owner chose "option A" for the buttons. DEV only.

## Contents

Website only. No change to the database or to the API's code.

- **Net Worth page:** the row of a gold account says below its name what the gold held has gained or lost, with the percentage, in green or red, as on the account's own page (`GoldGain.tsx`). Overview is unchanged.
- **Buttons:** Expense is red and Work green, as the amounts they lead to, and the same in DEV and PROD. Before, Expense had the app's tint, which in PROD is a teal close to the green of Work. The signs stay, so nothing depends on the colour alone.

## Checks

| Check | Result |
| --- | --- |
| `npm run check` | Passed |
| Browser tests of the changed parts, computer, iPhone and upright iPad | Passed; white text on both buttons is at least 4.5:1 over anything below |
| GitHub run [53225680755](https://github.com/welct0407/MW-Personal-Financials/actions/runs/53225680755) on `fa29ab3` | Passed at the first try: 206 unit, 198 database and 1,035 browser tests, 72 skipped |

## What is online

Only DEV, from `fa29ab3`; its database stays at V9. PROD stays at 1.0.3 and V8.

| Part | DEV |
| --- | --- |
| API image (same code, new version) | `sha256:17886f30cd7fb9332f300ba7f14ab59a0aec8147c054dcb13c2d9c0b8a46551b`; before it `sha256:2d0408f266f81ed4f60886b76cad3ec1aaf86955079bd55982ba0c3e7cfb2895` |
| Website | Hosting version `483538c31984bc4e`, build `e0077ad805d395b789fe524d`; before it `149441a119be3814` |

Firebase Hosting answered 503 to the first publication, before anything was switched; repeated, it went through. Checked: health 200 with the commit, the sign-in page with 1.2.0, no warning in the log, the loan app's DEV address 200. The log also shows that DEV has got the real gold price. The signed-in screens online were not looked at.

## Going back

The website of 1.1.1.
