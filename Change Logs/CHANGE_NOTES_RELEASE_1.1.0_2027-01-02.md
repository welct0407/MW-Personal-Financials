# Change notes — release 1.1.0, gold accounts, 2 January 2027

## Purpose

Owner, 1 January 2027: a new type of account for gold, held in baht weight (96.5%), with buying and selling, the price recorded with them, and today's value by the daily Thai price. Built from mock-ups the owner accepted ("Build it for Dev"). DEV only; PROD needs the owner's word.

## Contents

- **Database:** `V9__gold.sql`: the unit `GLD`, the account type `gold`, the price per baht weight of a purchase or sale, the association's selling price beside a rate, and the rules for gold. It only adds.
- **API:** average cost and profit (`gold.ts`), the daily price of the Gold Traders Association (`gold-price.ts`), and both with accounts, rates and transactions.
- **Website:** the gold account with its value, gain, Buy and Sell; "Gold You Already Own" in Add Account; gold in Accounts, Net Worth, Transactions and Exchange Rates.
- **Opening the app (older than gold):** when the first answer is lost, the app asks again after 2 and 5 seconds instead of 30, and a saved copy without entries no longer says "No Transactions". Found while looking for the browser test that stood still in the check of 1.0.3.

Design: [Gold accounts](../docs/Solution_Design.md#gold-accounts-release-110).

## Checks

| Check | Result |
| --- | --- |
| `npm run check` | Passed, 206 unit tests |
| Database tests | 196 passed before the last small fixes; those of gold and rates again after them, 34 passed |
| `scripts/live-database.test.sh`: V9 on V8 with data | Passed |
| Browser tests of the changed parts, computer and iPhone; gold also on both iPads | Passed, but for one old test on the iPhone (next line) |
| A test of entering without a connection, iPhone | Failed 1 of 20 times here and 2 of 40 on 1.0.3: the sign-in of the tests was not on the disk yet when the page was closed. The test sees to that itself now: 48 of 48 passed |
| Independent test of money, weights, access and two sales at once; review of the screens | No serious fault; the small points are in |

Not tried: a real iPhone or iPad, and VoiceOver.

## Going back

Website first, then the API of 1.0.3. V9 stays. With a gold account in use, archive it first: 1.0.3 does not know it.
