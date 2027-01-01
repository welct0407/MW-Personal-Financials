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
| GitHub's full check, run 53163627759 on `b24fb84` | Passed at the second attempt: 961 browser tests. One of the six browser groups was repeated once |

The repeated group: "the account that a transfer to someone last went to is chosen again" stood still at its last step until its 30 seconds were over, and passed in the same run when tried again. 35 runs of it on the own machine, alone and next to the tests it ran beside, all passed. The cause is not known; this release changes nothing about transfers.

## What is online

DEV first, then PROD, both from `b24fb84`, each step from its reviewed plan.

| Part | DEV | PROD |
| --- | --- | --- |
| API image | `sha256:eebfd6495ccfff9021e7ea8992b35eef32daf3cbba5e91a03d639bcaae7bec86`; before it `sha256:e3705be48d3c99205bb199eb705d7442d55fcc46eabe4b43c12340cd396c6e2f` | the same two |
| Database | V8, unchanged | V8, unchanged |
| Website | Hosting version `a07502119c172c86`, build `374ebb1d84e6639defe85da4`; before it `b26ec266069bf143` | Hosting version `3992747e1235bdb0`, build `c6ed7d1989043f487dc549f3`; before it `b07eed59eb26e4ea` |

Checked in both: health 200 with the commit, the sign-in page with 1.0.3, the icon of the right environment, no warning of the app in the log. The loan app answers 200 at both addresses. The signed-in screens online were not looked at.

## Going back

Website and API of 1.0.2, in any order.
