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

## Going back

The website of 1.1.1.
