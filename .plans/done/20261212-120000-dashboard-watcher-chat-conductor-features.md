# Plan: Feature folders 17f: watcher, chat and conductor in their folders

- **Base**: main (stacked on split/features-4, piece 17d-0, until its PR merges)
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 17, phase 17f)
- **Tickets**: #163 (part 6 of 6)
- **Waits for**: nothing (stacked on 17d-0)

## Goal

The last three features move to `apps/dashboard/features/<name>/`: watcher, chat and conductor. After this phase `server.mjs` only starts the server, builds `CTX` and spreads the routes of `FEATURES`. Nothing changes for the user; no endpoint goes away; every moved page file keeps its old URL.

Example, end to end:

1. Today the watcher lives in `routes/watcher.mjs`, `watcher-conditions.mjs`, `watcher-notify.mjs`, `watcher-pr-update.mjs` and about 20 `watcher-*` tests in `test/`.
2. After this plan they are in `features/watcher/`, with one list entry. Ana Example's plan with `- **Waits for**: #12 merged` still starts when #12 merges.

## Decisions taken for the owner

- **Same pattern as 17c and 17d.** `git mv`, fix every import and path string, one list entry with `oldPage`, the hand wiring leaves `server.mjs` and `main.js`, outside users on `KNOWN_USES`.
- **`chat-relay.mjs` and `lead-guard.mjs` stay at their paths**: the server and the launchd setup start them by path. The chat feature imports them.
- **conductor includes `dash-push`** (`routes/dash-push.mjs`) and `conductor.mjs`; `bin/dash.mjs` stays in `bin/`.
- **Parallel with 17d and 17e.** List conflicts in `features/index.mjs`, `KNOWN_USES`, `server.mjs` and `main.js` are resolved when the three branches are merged into one tree for the full suite.

## Hard rules

- No behaviour change, no endpoint removed, old page URLs keep working.
- No new npm dependency, no build step. Public repo, made-up test data only.
- Each file stays under about 800 lines.
- Restart after dashboard changes: `npm run restart` after the merge.

## Pieces (one Codex session each)

1. **watcher.** `routes/watcher.mjs`, `watcher-conditions.mjs`, `watcher-notify.mjs`, `watcher-pr-update.mjs`, `test/watcher-helpers.mjs` and the `watcher-*` and `routes-watcher-*` tests that test the watcher (a test of another feature's watcher hook stays with that feature).
2. **chat.** `routes/chat.mjs`, `chat-actions.mjs`, `chat-session.mjs`, `project-chat.mjs`, `page/js/chat/*`, tests `routes-chat*`, `routes-project-chat`, `dashboard-chat`, `dashboard-project-chat`, `watcher-chat`.
3. **conductor.** `conductor.mjs`, `routes/conductor.mjs`, `routes/dash-push.mjs`, `test/conductor-helpers.mjs`, tests `conductor-*`, `routes-conductor`, `routes-dash-push`, `watcher-dash-push`.

Each piece first lists its exact files with grep (importers, path strings, tests that read the files) and writes that list into the Result.

## How to verify

- After each piece: `node --test` on the moved tests, `test/features.test.mjs` and every test that reads page code; the import check; a test dashboard from the worktree in headless Chromium (no page error, the plans show, a chat opens); GET of each moved page file at its new and old URL.
- The full suite runs once on the merged tree of 17d, 17e and 17f.

## Result

- **watcher** → `features/watcher/`: `watcher.mjs` (was `routes/watcher.mjs`), `watcher-conditions.mjs`, `watcher-notify.mjs`, `watcher-pr-update.mjs`, `watcher-helpers.mjs` and the `watcher-*` and `routes-watcher-*` tests. `watcher-dash-push` went with the conductor. The shipyard rings are read lazily (`get RINGS()` in `routes/shipyard.mjs`), and the shipyard is built before the context check, because the check reads the getters of `CTX`.
- **chat** → `features/chat/`: `routes.mjs` (was `routes/chat.mjs`), `chat-actions.mjs`, `chat-session.mjs`, `project-chat.mjs`, the page files `composer.js`, `log.js`, `new-session.js`, `panel.js`, `stream.js`, the CSS `panel.css` and `new-session.css`, and the `routes-chat*`, `routes-project-chat`, `dashboard-chat` and `dashboard-project-chat` tests. `chat-relay.mjs` stays (the restart command and the relay run it by path). `watcher-chat` stays in `test/`. The context check reads `CTX` through `checkCtx`, which skips only the chat keys that the chat feature fills after it is built. The CSS cascade check found no rule that changes; the route-order check found no path served by two rows.
- **conductor** → `features/conductor/`: `conductor.mjs`, `routes.mjs` (was `routes/conductor.mjs`), `dash-push.mjs`, `conductor-helpers.mjs` and the `conductor-*`, `routes-conductor`, `routes-dash-push` and `watcher-dash-push` tests. `bin/dash.mjs` imports the new path.
- Every moved page file answers 200 at its old and new URL. `server.mjs` has 762 lines, `main.js` 781; the context check still runs before the features are built.
- Checks: after each piece `node --check`, the import check and a test dashboard in headless Chromium (no page error, the chat CSS rules are in the page). Scoped tests on the lane tree: 1,105 tests; 2 failed on stale test text (the check now reads `checkCtx`; the notification callers moved to `features/`), both fixed, and the fixed files pass (5 of 5).
- Codex review round 1: REQUEST CHANGES. Fixed: `checkCtx` let a deferred chat key pass even when `CTX` did not have it; now it passes only when the key exists (no getter runs), and each deferred key is checked for a value after the features are built (the server stops otherwise). Not fixed, listed under Open items: `shell/keys.js`, `shell/palette.js` and `ship/board.js` import chat files directly (on `KNOWN_USES`).
- Codex review round 2: APPROVE. Its one SHOULD FIX is under Open items. A test dashboard with the full list starts and the page answers 200.
- Found while fixing the same defect in 17e: `main.js` read `drawerBack` from `FEATURE_PAGES`, which holds a copy of the `export let`, so the Escape key closed the log instead of going back. `log.js` now gives `drawerBackNow()`; a test in `test/page-modules-c.test.mjs` covers it, and a revert check proves that it fails without the fix.
- The full suite runs once on the combined tree of 17d, 17e and 17f.

## Open items

- After merge: `git pull` and `npm run restart` in the main checkout.
- `shell/keys.js`, `shell/palette.js` and `ship/board.js` import chat page files directly (on `KNOWN_USES`), so a list without chat cannot load the page. Pass these functions through the page context when chat becomes optional.
- The test of the deferred chat keys reads the text of `server.mjs`. A test that starts the server with a missing deferred key, or with an undefined value after the build, would prove the behaviour.
- The parent plan item 17 is done when this PR merges.
