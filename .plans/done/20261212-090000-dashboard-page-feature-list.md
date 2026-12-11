# Plan: Feature folders 17d-0: the page side of the feature list

- **Base**: main (stacked on split/features-3 until the PR of 17c merges)
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 17, phase 17d, piece 0)
- **Tickets**: #163 (part 4 of 6, piece 0)
- **Waits for**: nothing (stacked on 17c)

## Goal

`page/js/main.js` imports no feature file. It reads the page code of every feature from one generated module, so a feature that leaves `features/index.mjs` also leaves the page, with no error.

Example, end to end:

1. Today `main.js` has 6 import lines into `features/` (`openFleet`, `openScout`, `scoutPeek`, `sprintBoxHtml`, `jumpCardHtml`, `fastLaneChip`, …) and passes these functions into the operation objects of other page modules (`checklistOperations`, the board, the router).
2. After this plan the server answers `GET /page/js/features.js` with a module that it builds from `FEATURES`: one `import * as` line per listed page file and `export const FEATURE_PAGES = { fleet: {…}, scout: {…}, sprints: {…}, … }` (the exports of each feature's page files, merged per feature).
3. `main.js` has one line `import { FEATURE_PAGES } from './features.js';` and takes each function from its feature (`const sprints = FEATURE_PAGES.sprints || {};`).
4. A developer removes the `scout` line from `features/index.mjs` and restarts. `/page/js/features.js` has no scout import, the top bar has no scout button, and the browser shows no page error.

## Decisions taken for the owner

- **A generated module, not a second hand-written list.** The server builds `/page/js/features.js` from `FEATURES` at startup (pure function `featurePagesModule(features)` in `routes/page.mjs`), so the server, the CSS and the page read one list. The imports are relative (`../../features/<name>/<file>`), so the browser URL matches the URL rule and each module loads once.
- **One object per feature, no merged flat object.** `FEATURE_PAGES.<name>` holds the exports of that feature's page files. Two features can export the same name without a clash; two page files of one feature cannot (the server does not start; a test checks it).
- **A missing feature is an empty object, and each use has a fallback.** An init is skipped, an HTML part gives `''`, a button or peek of a missing feature is not drawn. This is what makes "delete the folder and its list line" safe for the page.
- **Only `main.js` changes in this piece.** Other page modules that import a feature (`ship/plan-rows.js`, `ship/launch-bar.js`) stay on `KNOWN_USES`; they move to the operation objects with their own feature in 17d/17e.
- **`main.js` leaves the guard's allowed importers** (`test/features.test.mjs`): after this piece it imports no feature file.

## Hard rules

- No behaviour change with the full list; no endpoint removed; old URLs keep working.
- No new npm dependency, no build step (the module is built in memory at startup, as `main.js` values are filled today). Public repo, made-up test data only.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/routes/page.mjs`: `featurePagesModule(features)` and the `GET /page/js/features.js` row.
- `apps/dashboard/page/js/main.js`: the 6 feature imports become one import of `./features.js`, each use gets its fallback.
- `apps/dashboard/test/features.test.mjs`: `main.js` leaves the allowed importers; a test of `featurePagesModule` (one import per listed page file, no import for a feature that is not listed, the name-clash error).
- `apps/dashboard/test/routes-page.test.mjs`: the route answers the module with the JavaScript type.
- `apps/dashboard/AGENTS.md`: the page side of the feature rule.

## Steps (one Codex session)

1. Add `featurePagesModule(features)` and the route; test them.
2. Change `main.js` to read `FEATURE_PAGES`, with a fallback at each use; check every test that reads `main.js` source.
3. Remove `main.js` from the allowed importers; update the AGENTS.md rule.

## How to verify

- `node --test` on `test/features.test.mjs`, `test/routes-page.test.mjs`, `features/*/*.test.mjs` and every test that reads page code.
- A test dashboard in headless Chromium: no page error, the plans show; the fleet and scout drawers open; the checklist shows its sprint card and jump card.
- Removal check by hand: in a scratch copy of the worktree, delete the `scout` entry, start a test dashboard: no page error, no scout button.
- `node .claude/scripts/check-slot.mjs full` at the end.

## Result

- `main.js` imports no feature file. It has one import of `./features.js` and takes the functions of contracts-jump, sprints, scout, fleet and fast-lane from `FEATURE_PAGES`, each with a fallback (an empty string, or the empty sprint facts). The scout and fleet buttons are hidden when their feature is not listed.
- `routes/page.mjs` builds `/page/js/features.js` from `FEATURES` at startup (`featurePagesModule()`). `featurePageProblems()` reads the listed page files, and the server does not start when two page files of one feature export the same name. A page file `page/js/features.js` is refused (the name is reserved).
- `main.js` left the allowed importers of the guard test; a test checks that it imports no feature path.
- Checks: the scoped tests passed (699 tests, 0 fail); a test dashboard showed no page error and its plans; `/page/js/features.js` and the old and new scout URLs answer 200. Removal check: a scratch copy without the scout entry showed no page error. A revert check proves the duplicate test fails without the check.
- Codex review: round 1 REQUEST CHANGES (multi-name export missed, getter guard took property names, no fallback test; the fast-lane imports of `ship/` are left for 17e by decision); all fixed with revert checks. Round 2 REQUEST CHANGES on two residual points, listed under Open items (max 2 rounds).
- The full suite runs once on the combined tree of 17d, 17e and 17f, which hold this change.

## Open items

- After merge: `git pull` and `npm run restart` in the main checkout.
- `ship/plan-rows.js` and `ship/launch-bar.js` still import fast-lane (on `KNOWN_USES`); they move in 17e. Until then a list without fast-lane breaks those two page modules.
- `featurePageExports()` is a text scan, not a parser: a regular-expression literal with `,` or `;` inside an exported multi-name `const` can hide the later names. The real feature page files have no such line. Fix when a page file needs it: keep one name per `export const`.
- The fallback test checks the text of `main.js` (each name has a default, each line ends with `|| {}`), not the page running without a feature; the hand removal check (scout) covers that. A DOM-free test of `main.js` needs the 17d page modules to take their feature functions through operation objects.
