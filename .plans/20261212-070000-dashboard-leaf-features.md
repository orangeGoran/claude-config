# Plan: Feature folders 17c: scout, qa, fast-lane, contracts-jump and sprints in their folders

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 17, phase 17c)
- **Tickets**: #163 (part 3 of 6)
- **Waits for**: nothing (#182 and #183 are merged)
- **Status**: parked

> Runs by hand with Codex in the worktree split-features-3 (branch split/features-3). It is parked so the watcher does not start it; its draft PR moves this file to .plans/done.

## Goal

Five more features move to `apps/dashboard/features/<name>/`, each with its server code, page code and tests, wired through `features/index.mjs` like fleet. Nothing changes for the user; no endpoint goes away.

Example, end to end:

1. Today sprints live in `sprints.mjs`, `routes/sprints.mjs`, `page/js/checklist/sprints.js`, `page/js/checklist/sprint-share.js` and 7 test files, and `server.mjs` imports `sprintsRoutes` by hand.
2. After this plan all of them are in `features/sprints/`. The list entry `{ name: 'sprints', routes: sprintsRoutes, needs: SPRINTS_NEEDS, css: [], page: ['sprints.js', 'sprint-share.js'], oldPage: { 'sprints.js': 'checklist/sprints.js', 'sprint-share.js': 'checklist/sprint-share.js' } }` wires them. Ana Example opens the checklist and sees the same sprint cards.

## Decisions taken for the owner

- **Known outside users are listed, not hidden.** fast-lane, sprints and contracts-jump are imported by other modules today (for example `routes/launch.mjs` imports `fast-lane.mjs`). The guard test keeps one explicit list of these imports (`KNOWN_USES`: importer file → feature). An import that is not on the list fails the test. Each later phase removes lines from the list; when it is empty, a feature can go with its folder and its list line.
- **The sprint CSS stays in `page/js/checklist/cards.css`** in this phase: its rules are mixed with the checklist card rules, and moving them to the end of the cascade can change the look. It moves with checklist in 17d. The sprints entry has `css: []`.
- **qa has no endpoints on the dashboard port**: its entry has no `routes`. `routes` becomes optional in a list entry. The server still starts the QA report server with `startQaReports` from `features/qa/qa-reports.mjs`; that import is on `KNOWN_USES`.
- **`routes/plan-actions.mjs` stays**: it holds the jump endpoints and the archive endpoints together; it is split with plans in 17e. contracts-jump moves `contracts-jump.mjs`, the page `checklist/jump-card.js` and its tests.
- Test file names stay when they move.

## Hard rules

- No behaviour change, no endpoint removed (each moved page file keeps its old URL through `oldPage`).
- No new npm dependency, no build step. Public repo, made-up test data only.
- Restart after dashboard changes: `npm run restart` after the merge.

## Pieces (one Codex session each)

1. **Guard and scout.** `test/features.test.mjs`: one generic guard for every listed feature (no file outside `features/<name>/` imports it, except `features/index.mjs`, `page/js/main.js`, `test/dashboard-helpers.mjs` and the `KNOWN_USES` list); `routes` optional in an entry (server, `featureNeeds`, `featureRoutes`). Move scout: `routes/scout.mjs` → `features/scout/routes.mjs`, `page/js/drawers/scout.js` → `features/scout/drawer.js`, `drawers/scout.css` → `features/scout/scout.css` (check its rules against the CSS files after it, as for fleet), tests `routes-scout`, `dashboard-scout`.
2. **qa.** `qa-reports.mjs` → `features/qa/qa-reports.mjs`, tests `qa-reports`, `dashboard-qa`.
3. **fast-lane.** `fast-lane.mjs`, `routes/fast-lane.mjs` → `routes.mjs`, `page/js/fast-lane.js` → `features/fast-lane/page.js`, tests `fast-lane`, `routes-fast-lane`, `dashboard-fast-lane`, `fast-lane-page`.
4. **contracts-jump.** `contracts-jump.mjs`, `page/js/checklist/jump-card.js`, tests `contracts-jump`, `watcher-contracts-jump`.
5. **sprints.** `sprints.mjs`, `routes/sprints.mjs` → `routes.mjs`, `page/js/checklist/sprints.js`, `sprint-share.js`, tests `sprints`, `routes-sprints`, `dashboard-page-sprints-a/-b`, `conductor-sprints-a/-b`, `watcher-sprints`.

Each piece: `git mv`, fix every import and path string, add the list entry with `oldPage`, remove the hand wiring from `server.mjs`, `styles.mjs` and the test header, add the outside users to `KNOWN_USES`, and run the tests that read or import the moved files.

## How to verify

- After each piece: `node --test` on the moved tests, `test/features.test.mjs`, every test that reads page code; a test dashboard from the worktree in headless Chromium (no page error, the plans show) and GET of each moved page file at its new and old URL.
- `node .claude/scripts/check-slot.mjs full` at the end.

## Open items

- After merge: `git pull` and `npm run restart` in the main checkout.
- 17d: the sprint and jump CSS out of `cards.css`, with checklist.
