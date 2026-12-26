# Change notes — version format, iOS style and login requirement, 26 December 2026

## Purpose
Record three owner instructions: versions in 1.0.0 format, iOS-style UI following the Credit App, and the same-two-users login requirement.

## Changes
- `AGENTS.md`: own versions in major.minor.patch format, `package.json` as the single source, tags `v1.0.0`; replaces the F001 numbering.
- `docs/Solution_Design.md`: B1 build design section; `app_settings` dropped; account currency never changes; V1 holds six tables; version format, visual style sources, login requirement with the owner's decision for option A, the allowed-people rule, the go-ahead for `main` and B1, open questions.
- Application (Byte): `/health` and `build-version.json` report `version`; `build-version.json` also has `build`, the content hash.
- iOS style (Echo's spec, built by Byte): `apps/pwa/src/tokens.css` with the loan app's type, colour and glass values as of R247; large title, floating glass tab bar up to 1050 px, sidebar from 1051 px; teal for PROD, indigo for DEV, with separate icons.

## Checks
| Command | Result |
| --- | --- |
| `npm run check` | Pass on the committed files, 11 unit tests |
| `npm run build:prod` | Pass, exit 0; a malformed version fails the build |
| `npx playwright test --trace off` | Pass on the committed files, 5 tests in Chromium |
| Design review (Echo) | Accepted at five sizes in light and dark, with Increase Contrast, Reduce Transparency, Reduce Motion and forced colours; two small fixes added |
| `GET /health` | 200, `version` 1.0.0 |
| GitHub run 51957533663 on `main` at 2994869 | Pass: check job and browser tests (10 passed, 6 skipped) on Chromium plus iPhone and iPad WebKit profiles |
| GitHub run 51958142325 on 1c42eb8 | Pass: 14 browser tests passed, 6 skipped, including the iPhone and iPad WebKit profiles |

## Not run
- WebKit on these files: left to the GitHub run on this branch.
- A real iPhone or iPad: blur, safe areas, Text Size, Home Screen name.
- Container build. Google sign-in is not built yet.

## Recovery
Revert the commit that carries this batch. Nothing is deployed.

## Open questions
- Owner approval for every cloud resource, the DEV and PROD databases, DNS and the shared sign-in change in MW-Credit-App.

## Remaining work
Batch B1 with the version-one tables, tested only on a temporary database; entering the two allowed users per environment after owner authorization.
