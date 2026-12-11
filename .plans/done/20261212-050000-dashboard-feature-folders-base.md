# Plan: Feature folders 17a: the feature list, the URL rule, and fleet as the first feature

- **Base**: split/page-lane-4 (PR #181), then main after #181 merges
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 17, phase 17a)
- **Tickets**: #163 (part 1 of 6)
- **Waits for**: nothing (plans 12 to 16 are done; #181 is stacked below)

## Goal

Add the base that every later feature move needs, and move one small feature, fleet, through it end to end. After this plan, `apps/dashboard/features/index.mjs` names the features; the server builds their endpoints from it, the page serves their modules, and the CSS list adds their CSS. No endpoint changes; nothing changes for the user.

Example, end to end:

1. Today fleet lives in 4 places: `fleet.mjs`, `routes/fleet.mjs`, `page/js/drawers/fleet.js` with `fleet.css`, and 4 test files in `test/`. `server.mjs` imports `fleetRoutes` and `FLEET_NEEDS` by hand, `styles.mjs` names `js/drawers/fleet.css`, and 34 test files import `routes/fleet.mjs` in their header.
2. After this plan all of fleet is in `features/fleet/`. `features/index.mjs` has one entry: `{ name: 'fleet', routes: fleetRoutes, needs: FLEET_NEEDS, css: ['fleet.css'] }`. The server builds `fleet` from that entry; the page loads `/features/fleet/drawer.js`; the CSS comes from the entry; `npm test` finds `features/fleet/*.test.mjs`.
3. Ana Example opens the dashboard and clicks the fleet drawer: it opens and shows the same rows as before.

## Phases of #163 (written into the parent plan)

- **17a** (this plan): the feature list, the URL rule, the test header, fleet.
- **17b**: `core/` and `bin/`: the shared server code (router, groups, watch, run-rules, the conductor slugs and line I/O, the insights usage readers) to `apps/dashboard/core/`; `dash.mjs`, `restart.mjs`, `state-load.mjs` to `apps/dashboard/bin/` (with the allow rules, the AGENTS table and docs). `server.mjs` stays where it is (the launchd plist and setup.sh name it).
- **17c**: the leaf features: qa, fast-lane, scout, sprints with contracts-jump (split `checklist/cards.css` first).
- **17d**: a page-side registry (features give their keys and palette entries; `shell/keys.js` and `shell/palette.js` stop importing feature modules), then checklist with questions, insights, settings with onboarding, palette, tabs.
- **17e**: pr with files and worktrees (split `routes/github.mjs`), launch, plans (with their inline rows in `server.mjs`).
- **17f**: watcher, chat, conductor (CTX getters, the relay path, the lead-guard path in hooks).

## Decisions taken for the owner

- **One URL rule for page files: the URL is the path below `apps/dashboard/`.** `page/js/x.js` is served at `/page/js/x.js`, and `features/fleet/drawer.js` at `/features/fleet/drawer.js`. So a relative import resolves to the same file in Node (the tests) and in the browser, and a module loads only once (two URLs for one file would give two copies of its state). `page.html` loads `/page/js/main.js`. `/app.js` and `/js/main.js` answer `import '/page/js/main.js';`, and the old `/js/<file>` rows stay, so no endpoint goes away and an open page from before the restart still starts.
- **The list is plain imports, no dynamic loading.** `features/index.mjs` imports each feature's server module and exports `FEATURES`, an array of `{ name, routes, needs, css, page }`. `server.mjs` builds each entry with `routes(CTX)`, adds its `needs` to the context check, and spreads its routes into `ROUTES` at the place where fleet's rows are today. `CTX.fleetNow` reads the built feature by name.
- **Feature CSS goes after the core CSS, in list order.** `styles.mjs` keeps its core list and adds each feature's `css` at the end. The step checks that no rule of `fleet.css` competes with the three files that came after it before (`tabs.css`, `palette.css`, `panel-frame.css`).
- **The page entry still imports fleet's page module by hand** in this phase. The page-side registry is phase 17d.
- **Test file names stay** when they move (`features/fleet/routes-fleet.test.mjs`), so `git log --follow` and the names in old plans still match.

## Hard rules

- No behaviour change, no endpoint removed.
- No new npm dependency, no build step.
- Public repo, made-up test data only.
- Tests for logic changes: the new list, URL rule and CSS order get tests.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- New: `apps/dashboard/features/index.mjs`, `apps/dashboard/features/fleet/` (`fleet.mjs`, `routes.mjs`, `drawer.js`, `fleet.css`, `fleet.test.mjs`, `routes-fleet.test.mjs`, `dashboard-fleet.test.mjs`, `watcher-fleet.test.mjs`), `apps/dashboard/test/features.test.mjs`.
- Changed: `server.mjs`, `routes/page.mjs`, `page/page.html`, `page/styles.mjs`, `page/js/main.js`, `test/dashboard-helpers.mjs` and the `dashboard-*` tests that repeat its import header, the tests that read page URLs, `package.json` (test glob), `apps/dashboard/AGENTS.md`, root `AGENTS.md` (layout and the restart rule), `.claude/bootstrap.json`, `.claude/scripts/plan-lanes.mjs` (`FOOTPRINT_ROOTS`).

## Steps

1. **The test header.** The `dashboard-*.test.mjs` files that repeat the route-module import block import those names from `test/dashboard-helpers.mjs`, which re-exports them. Only import lines change; every file keeps its checks.
2. **The URL rule.** `routes/page.mjs` serves every `.js` file below `page/js/` (any depth) at `/page/js/<path>`, and the files below `features/<name>/` that a feature lists in `page` at `/features/<name>/<file>`. `page.html` loads `/page/js/main.js` (filled as today). `/app.js` and `/js/main.js` become the one-line import of `/page/js/main.js`; the other `/js/<file>` rows stay.
3. **The feature list.** Add `features/index.mjs` (empty list first), let `server.mjs` build, check and route the listed features, let `styles.mjs` add their CSS, and add `apps/dashboard/features/*/*.test.mjs` to the `test` glob of `package.json`. `server.mjs` stays under 800 lines.
4. **Move fleet.** `git mv` the 4 code files and 4 test files to `features/fleet/`, fix the import paths, add the fleet entry to the list, remove fleet's hand wiring from `server.mjs`, `styles.mjs` and the test header, and import `../../features/fleet/drawer.js` in `main.js`.
5. **Guard test `test/features.test.mjs`.** Each list entry has its folder and its named files; each folder below `features/` has a list entry; the page serves each listed page file at its URL; the CSS of each feature is in `pageCss()`; and no file outside `features/fleet/` imports from it, except `features/index.mjs` and `page/js/main.js`.
6. **Docs.** `apps/dashboard/AGENTS.md` and the root `AGENTS.md` layout name `features/` and the URL rule; the restart rule, `bootstrap.json` and `FOOTPRINT_ROOTS` add `apps/dashboard/features/`.

## How to verify

- `node --test` on every test that reads page code, and on `features/fleet/*.test.mjs` and `test/features.test.mjs`.
- A test dashboard from the worktree (`DASH_PORT=49xx DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`) loaded in headless Chromium: no page error, the plan list shows the plans, `/features/fleet/drawer.js` is 200 `text/javascript`, `/app.js` is the one-line import.
- `node .claude/scripts/check-slot.mjs full`.

## Result

- Done in 4 Codex pieces, each checked: the test header (224 of 224 tests before and after, only import lines changed), the URL rule, the feature list, and fleet.
- The CSS check found no rule of `fleet.css` that competes with `tabs.css`, `palette.css` or `panel-frame.css`, so fleet's CSS moved to the end of the cascade.
- Tests that read the page code, the fleet tests and the guard: 884 tests, 883 pass, 1 skipped (the macOS-only build test).
- Browser check: a test dashboard from the worktree in headless Chromium: no page error, the plan list shows the plans, `/features/fleet/drawer.js` is 200 `text/javascript`, `/api/fleet` is 200, the fleet CSS is in the page, and `/app.js` answers `import '/page/js/main.js';`.
- `server.mjs` is 797 lines.
- Codex review round 1: 1 MUST FIX (the old URL `/js/drawers/fleet.js` answered 404) and 1 SHOULD FIX (the import guard saw only one-line imports). Fixed: a feature entry can name the old URLs of its page files (`oldPage`), and each old URL answers `export * from '/features/<name>/<file>';`, so one module instance stays; the guard scans the whole file for static, multi-line and dynamic imports. The old-URL test fails without the fix.
- Codex review round 2: 2 SHOULD FIX in the guard (it missed side-effect imports such as `import '../features/fleet/drawer.js';`, and it did not check the `oldPage` values). Fixed: the scan also finds side-effect imports, and each `oldPage` value must have the form the page route serves (`OLD_PAGE_PATH`, exported by `routes/page.mjs`) and must not be a file that is still in `page/js/`. Each new check fails without its fix.

## Open items

- After merge: `git pull` and `npm run restart` in the main checkout.
- Phases 17b to 17f.
