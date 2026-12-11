# Plan: Feature folders 17b: the shared server code to core/, the hand-run commands to bin/

- **Base**: split/features-1 (PR #182, stacked on PR #181), then main after both merge
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 17, phase 17b)
- **Tickets**: #163 (part 2 of 6)
- **Waits for**: nothing (stacked on 17a)

## Goal

The server code that many features use moves to `apps/dashboard/core/`, and the commands that a person or the conductor runs by hand move to `apps/dashboard/bin/`. Later feature moves then point at stable paths. Nothing changes for the user, and every command line that works today still works.

Example, end to end:

1. Today `routes/scout.mjs` imports `plistScript` from `../restart.mjs`, and 9 modules import `../watch.mjs`. A conductor chat runs `node <repo>/apps/dashboard/dash.mjs --port 4823 ledger galileon`.
2. After this plan `watch.mjs` is `core/watch.mjs`, `plistScript` is in `core/launchd.mjs`, and the code of `dash.mjs` is in `bin/dash.mjs`. The same conductor command still works: `apps/dashboard/dash.mjs` is a one-line forwarder that runs `bin/dash.mjs` with the same arguments.

## Decisions taken for the owner

- **Moved to `core/`:** `router.mjs`, `groups.mjs`, `watch.mjs`, `run-rules.mjs` (each is imported by several features), and `plistScript` out of `restart.mjs` into `core/launchd.mjs` (scout and restart both use it; scout must not import a command). The conductor slugs, the line I/O helpers and the insights usage readers move with their features later (17f, 17d), because they live in big feature files today.
- **The page-side shared modules (`text.js`, `markdown.js`, the shell) stay in `page/js/`** in this phase. They move with the page-side registry in 17d, so the page URL rule changes only once.
- **Moved to `bin/`:** `dash.mjs`, `restart.mjs`, `state-load.mjs`. `server.mjs` stays where it is (the launchd plist, `scripts/setup.sh`, the docs media script and `bootstrap.json` name it). `insights.mjs` stays (7 modules import it as a library; it moves with insights in 17d). `chat-relay.mjs` and `lead-guard.mjs` stay (the server starts them by path; the lead-guard path is written into the hooks of lead chats).
- **The old command paths stay as one-line forwarders** (`apps/dashboard/dash.mjs`, `state-load.mjs`, `restart.mjs`), because `.claude/settings.json` allow rules, the conductor's allow rule in running lead chats, `package.json` and the docs name them. The forwarder passes the same arguments and exit code. Docs name the old path, which keeps working. Removing the forwarders needs the owner to change the allow rules: an open item, not part of this plan.

## Hard rules

- No behaviour change; every command line of the AGENTS.md table, `package.json` and the docs still works.
- No change to `.claude/settings.json`.
- No new npm dependency, no build step. Public repo, made-up test data only.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- Moved: `router.mjs`, `groups.mjs`, `watch.mjs`, `run-rules.mjs` → `core/`; `dash.mjs`, `restart.mjs`, `state-load.mjs` → `bin/`. New: `core/launchd.mjs`, the 3 forwarders.
- Changed: every importer of the moved files (server, routes, features/fleet, tests, `test/dashboard-helpers.mjs`), `apps/dashboard/AGENTS.md`, the root `AGENTS.md` layout, `test/features.test.mjs` (core and bin are not features).

## Steps

1. **core/.** `git mv` the 4 files to `core/`, move `plistScript` to `core/launchd.mjs` (restart and scout import it from there), fix every import and path string (tests that read a file by path too). The moved files keep their tests in `test/` (they are core, not a feature).
2. **bin/.** `git mv` the 3 commands to `bin/`, fix their relative imports, keep each main guard working when it is started through the forwarder, and add the 3 forwarders at the old paths. Tests: each forwarder runs its command (for example `node apps/dashboard/dash.mjs` with no arguments prints the same usage text and exit code as `node apps/dashboard/bin/dash.mjs`), and `restart.mjs` as a forwarder still reaches its main code path (test with a dry or help mode if it has one, else with the main-guard function).
3. **Guard.** `test/features.test.mjs` treats `core/` and `bin/` as not features (they are not in `FEATURES` and the folder check skips them). A new test: no file in `core/` imports from `features/` or `bin/` (core depends on nothing above it).
4. **Docs.** `apps/dashboard/AGENTS.md` and the root `AGENTS.md` layout name `core/` and `bin/` in one line each.

## How to verify

- `node --test` on every changed test, every test that reads page code, and `features/*/*.test.mjs`.
- Each command line of the AGENTS.md table that is safe to run (`node apps/dashboard/dash.mjs` usage, `node apps/dashboard/state-load.mjs` usage) prints the same text as before.
- A test dashboard from the worktree in headless Chromium: no page error, the plans show.
- `node .claude/scripts/check-slot.mjs full`.

## Result

- Done in 2 Codex pieces, each checked: core/ (355 related tests pass; only paths changed), then bin/ with the forwarders, the guard and the docs.
- `node apps/dashboard/dash.mjs` and `node apps/dashboard/state-load.mjs` with no arguments print the same usage text and exit code (2) before the move, through the forwarder and through `bin/`. `bin/restart.mjs` exports `isMain()`, which is true for both paths; `package.json` still runs `node apps/dashboard/restart.mjs`.
- `.claude/settings.json` is unchanged; the conductor's `dashCmd` keeps the old path.
- Browser check after core/: a test dashboard from the worktree in headless Chromium: no page error, the plans show, `/api/state` is 200.

## Open items

- After merge: `git pull` and `npm run restart` in the main checkout.
- Owner: when wanted, point the allow rules of `.claude/settings.json` and the conductor at `bin/` and remove the forwarders.
