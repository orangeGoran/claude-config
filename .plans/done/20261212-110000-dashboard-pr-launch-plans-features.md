# Plan: Feature folders 17e: pr, launch and plans in their folders

- **Base**: main (stacked on split/features-4, piece 17d-0, until its PR merges)
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 17, phase 17e)
- **Tickets**: #163 (part 5 of 6)
- **Waits for**: nothing (stacked on 17d-0)

## Goal

Three features move to `apps/dashboard/features/<name>/`: pr (with files and worktrees), launch and plans. `routes/plan-actions.mjs` is split: its jump endpoints go to contracts-jump, its archive endpoints to plans. Nothing changes for the user; no endpoint goes away; every moved page file keeps its old URL.

Example, end to end:

1. Today a launch goes through `routes/launch.mjs`, `launch-gate.mjs`, `start-order.mjs` and `page/js/ship/launch-bar.js`, and `launch-bar.js` imports `features/fast-lane/page.js` directly (a `KNOWN_USES` pair).
2. After this plan they are in `features/launch/`, and `launch-bar.js` gets the fast-lane functions through `FEATURE_PAGES` or an operation object, so the pair leaves `KNOWN_USES`. Ana Example starts a plan with the same button and sees the same fast-lane chip.

## Decisions taken for the owner

- **Same pattern as 17c and 17d.** `git mv`, fix every import and path string, one list entry with `oldPage`, the hand wiring leaves `server.mjs` and `main.js`, outside users on `KNOWN_USES`.
- **pr includes files and worktrees**: `page/js/pr/*`, `page/js/files/*`, `routes/github.mjs`, `routes/gh-lists.mjs`, `routes/worktrees.mjs`, `pr-update.mjs`, `pr-images.mjs`, because the PR view is their only user.
- **`routes/plan-actions.mjs` is split**: the jump endpoints move to `features/contracts-jump/routes.mjs`, the archive endpoints to `features/plans/`.
- **`ship/plan-rows.js` and `ship/launch-bar.js` leave `KNOWN_USES`** (fast-lane) in this phase.
- **Parallel with 17d and 17f.** List conflicts in `features/index.mjs`, `KNOWN_USES`, `server.mjs` and `main.js` are resolved when the three branches are merged into one tree for the full suite.

## Hard rules

- No behaviour change, no endpoint removed, old page URLs keep working.
- No new npm dependency, no build step. Public repo, made-up test data only.
- Each file stays under about 800 lines.
- Restart after dashboard changes: `npm run restart` after the merge.

## Pieces (one Codex session each)

1. **pr.** The files named above, tests `routes-github`, `routes-gh-lists`, `routes-worktrees`, `dashboard-github`, `dashboard-worktrees`, `dashboard-page-pr-modules`, `pr-update`, `pr-images` (with `pr-image-cases.mjs`), `watcher-pr-update-a/-b`, `routes-watcher-pr-update` only when they test pr code and not the watcher.
2. **launch.** `routes/launch.mjs`, `launch-gate.mjs`, `start-order.mjs`, `page/js/start-order.js`, `page/js/slot-wait.js`, `page/js/ship/launch-bar.js`, tests `routes-launch`, `dashboard-launch`, `launch-gate`, `start-order`, `slot-wait`, `watcher-launch-queue`, `watcher-dash-launch`.
3. **plans.** `routes/project-plans.mjs`, the archive part of `routes/plan-actions.mjs`, `plan-tree.mjs`, `board.mjs`, `page/js/ship/*` (the rest), tests `routes-project-plans`, `routes-plan-actions`, `plan-tree`, `board`, `dashboard-plans`, `ship-modules`.

Each piece first lists its exact files with grep (importers, path strings, tests that read the files) and writes that list into the Result. A file that more than one feature uses goes to `core/` (server) or stays in `page/js/` (page), with the reason in the Result.

## How to verify

- After each piece: `node --test` on the moved tests, `test/features.test.mjs` and every test that reads page code; the import check; a test dashboard from the worktree in headless Chromium (no page error, the plans show, a PR view opens); GET of each moved page file at its new and old URL.
- The full suite runs once on the merged tree of 17d, 17e and 17f.

## Result

- **pr** → `features/pr/`: `routes.mjs` (was `routes/github.mjs`), `pr-images.mjs`, the page files `view.js`, `worktree-view.js`, `body-sections.js`, `merged-card.js` (from `page/js/pr/`) and `diff.js`, `dividers.js`, `image-view.js`, `monaco.js`, `not-pushed.js`, `selected-lines.js` (from `page/js/files/`), and the tests `dashboard-github`, `pr-images`, `routes-github`. `pr-update.mjs` went to `core/`, because the watcher also uses it. `routes/gh-lists.mjs` and `routes/worktrees.mjs` stay, because other features use them. `page/js/pr/tabs.js` stays, because the palette imports it. `merged.css` and `review.css` stay in `page/js/pr/`: they also hold the shared tour, chat and `.add`/`.del` rules.
- **launch** → `features/launch/`: `routes.mjs` (was `routes/launch.mjs`), `start-order.js`, `launch-bar.js`, `launch.css` (the three launch-bar rules of `drawers/lanes.css`), and the tests `routes-launch`, `launch-gate`, `start-order`, `slot-wait`. `launch-gate.mjs` and `start-order.mjs` went to `core/`, because `routes/project-runs.mjs` and `server.mjs` also use them. `page/js/slot-wait.js` stays, because the plan rows also import it. `launch-bar.js` gets the fast-lane functions through its context and left `KNOWN_USES`.
- **plans** → `features/plans/`: `project-plans.mjs` (was `routes/project-plans.mjs`), `routes.mjs` (the archive endpoints of `routes/plan-actions.mjs`), the page files `plan-detail.js`, `left-menu.js`, `plan-tree.js`, `plan-tree.css` (the tree-only rules), and the tests `board`, `plan-tree`, `routes-plan-actions`, `routes-project-plans`, `ship-modules`. The jump endpoints of `plan-actions.mjs` are in `features/contracts-jump/routes.mjs`. `board.mjs` and `plan-tree.mjs` went to `core/` (the conductor, the runs, dash-push, PR and the CLI use them). `ship/plans.js`, `ship/plan-rows.js`, `ship/board.js` and `plan-list.css` stay, because the shell imports them. `plan-rows.js` gets the fast-lane chip through its context and left `KNOWN_USES`.
- The archive, unarchive and jump rows are served through the feature list; the route-order check found no other row with the same method and path. The CSS specificity check found no rule whose result changes (`launch.css`: no competing core rule; `plan-tree.css`: the generic `.chip` rule has lower specificity, and the `i` rules of other files style other containers).
- Every moved page file answers 200 at its old and new URL. `server.mjs` has 768 lines, `main.js` 764; the context check still runs before the features are built.
- Defect found by the scoped run and fixed at the root: `features/plans/routes.mjs` returned `{ ...projectPlansRoutes(ctx) }`, and the spread copied the value of the `indexPass` getter and dropped its setter. The plan list then never moved the pass counter, and a new validation report in the same folder mtime did not count. It now keeps the property descriptors; the `dashboard-plans` cache test failed before the fix and passes after it.
- Checks: after each piece `node --check`, the import check and a test dashboard in headless Chromium (no page error; the moved CSS rules are in the page; the moved POST routes answer). Scoped tests on the lane tree: pr 1,252 of 1,253 (one load timeout, passes alone), launch 133 of 133, plans 1,148 of 1,151; the 3 failures (two stale tests and the `indexPass` defect) are fixed and their files pass.
- Codex review round 1: REQUEST CHANGES, 3 findings, all fixed. `main.js` read `fastUntil` from `FEATURE_PAGES`, which holds a copy of the `export let`, so the fast refresh after a launch never started; `launch-bar.js` now gives `fastUntilNow()`. The fallbacks of `fastLaneSaves` (an object with `set` and `ready`) and of `collapsedProjects` and `foldedParents` (empty sets) now have the shapes their callers use. A test in `test/page-modules-c.test.mjs` covers them; a revert check proves that it fails without the fix.
- Codex review round 2: APPROVE. Its one SHOULD FIX is under Open items.
- The full suite runs once on the combined tree of 17d, 17e and 17f.

## Open items

- After merge: `git pull` and `npm run restart` in the main checkout.
- The fallback checks of `main.js` in `test/page-modules-c.test.mjs` read the source text. A test that loads the page with launch, fast-lane or plans not listed would prove the fallbacks in use.
- `plan-list.css` and the rest of `page/js/ship/` stay in the core until the shell gets their functions through the page context.
