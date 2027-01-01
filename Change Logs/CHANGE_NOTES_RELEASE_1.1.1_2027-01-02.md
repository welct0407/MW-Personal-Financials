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

## Going back

The website of 1.1.0.
