# Plan: Feature folders 17e: pr, launch and plans in their folders

- **Base**: main (stacked on split/features-4, piece 17d-0, until its PR merges)
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 17, phase 17e)
- **Tickets**: #163 (part 5 of 6)
- **Waits for**: nothing (stacked on 17d-0)
- **Status**: parked

> Runs by hand with Codex in a worktree, in parallel with 17d and 17f. It is parked so the watcher does not start it; its draft PR moves this file to .plans/done.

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

Not done yet.

## Open items

- After merge: `git pull` and `npm run restart` in the main checkout.
