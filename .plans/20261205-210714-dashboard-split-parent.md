# Plan: Split the dashboard monolith — parent plan

> **Master plan.** This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main

## Goal

The dashboard code moves out of two very large files into small modules, one module per area, with no change for the user. Today `apps/dashboard/server.mjs` has 8544 lines and `apps/dashboard/page/app.js` has 9644 lines (`wc -l apps/dashboard/server.mjs apps/dashboard/page/app.js`, 2026-12-05). A change to one area (for example the Scout) then touches one small file, and an area's logic can get its own unit tests.

## Example, end to end

1. Today the owner fixes the Scout drawer. The page code is in `app.js` (the `// --- 🔭 Scout drawer` section, about 200 lines in a file of 9644 lines). The server code is two `if (url.pathname === '/api/scout…')` lines in a chain of about 100 such lines in `server.mjs`, and `scoutStatus()` somewhere else in the same file.
2. After plan 1, every endpoint is one row of a route table (`ROUTES` in `server.mjs`), and a small router (`apps/dashboard/router.mjs`) finds the row of a request.
3. After plan 2, the Scout rows and their functions are in their own module, and `server.mjs` only registers them.
4. After plan 4, the Scout drawer is its own page module, `page/js/scout.js`, loaded with `import`.
5. The owner opens two files of about 200 lines each, not two files of about 9000 lines.

## Decisions taken by the owner (2026-12-05, in the chat)

- **Modules first, no framework (1A).** The split uses plain Node modules on the server and plain browser modules (ES modules) on the page. No build step, and no npm dependency (the root hard rule stays).
- **No UI library now.** No Preact, Lit or similar. The page keeps its own drawing code (`innerHTML`, `esc()`, the scroll and focus fixes). Look at it again after the page split (see Open decisions).
- **Server first.** Plan 1 is the server route table; the owner agreed to the order "server router, then page modules" in the chat.
- **One area at a time.** Each plan moves one area or a few small areas, so each PR is small and the full test suite proves that nothing changed.

## Plans, in order

1. **The route table** — `.plans/20261205-210714-dashboard-route-table.md`. A pure router module (`apps/dashboard/router.mjs`) and one route table in `server.mjs` that replaces the `if (url.pathname === …)` chain of the request handler. The handlers stay in `server.mjs`. No endpoint changes, except that an unknown path always answers 404.
2. **The shared server context and the first areas out** — `.plans/20261206-155243-dashboard-server-context.md`. A context object that a route module gets from `server.mjs` (the `json()` helper, `projByName()`, the registry and the state reads), in the same way `CONDUCTOR_IO` gives file access to `conductor.mjs` today. Then the Scout and Fleet rows and their functions move into their own modules. Waits for plan 1.
3. **The other server areas out** (ticket #63, the umbrella ticket of 3a to 3f; each not-written child has its own ticket below) — one child plan per area, each a route module `apps/dashboard/routes/<area>.mjs` with `<AREA>_NEEDS` and `<area>Routes(ctx)`, as plan 2 does. Each waits for plan 2 (it uses its context), not for the other child plans; two of them that run at the same time both add keys to `CTX`, and the second one merges `main` first (`/merge-parent`). The order is the order below.
   - **3a. Sprints** — `.plans/20261206-160714-dashboard-routes-sprints.md`. The `// ---------- sprints:` section and the seven `/api/sprint…` rows move to `routes/sprints.mjs`; the ledger, the board, the lead chats and the watcher call `sprints.load`, `sprints.active`, `sprints.state` and `sprints.tick`.
   - **3b. Pull requests, the board and local changes** — `.plans/20261206-210252-dashboard-routes-github.md`. The rows `/api/pr`, `/api/pr-diff`, `/api/pr-image`, `/api/pr-file`, `/api/pr-refresh`, `/api/pr-action`, `/api/local*`, `/api/board`, `/api/questions/trusted` and the functions that only they use move to `routes/github.mjs`. `gh`, the PR list cache (`prLists` stays server state in `CTX`), the needs-triage and PO questions sections, `gitRaw`, `gitIn`, `pullRoot` and the PR update after a merge stay in `server.mjs` (the watcher and the checklist read them). Waits for 3a, not only for plan 2: the board read uses `sprints.load` of 3a.
   - **3c. The launch queue and the run actions** — `.plans/20261207-154301-dashboard-routes-launch.md`. The launch-queue section (except `planWaits()`) and the launch functions of the actions section (`runLauncher`, `launchPipeline`, `launchGeneric`, `clearGenericRun`, …), `cleanup()`, `runLanes()` and `lanesFixPrompt()` move to `routes/launch.mjs`, with the rows `/api/launch`, `/api/launch-gate`, `/api/unqueue`, `/api/launch-generic`, `/api/clear-run`, `/api/resume`, `/api/cleanup`, `/api/log`, `/api/report`, `/api/lanes`, `/api/lanes-all`; the module owns the line's state, and the watcher, `/api/state` and the test tick call `launch.*`. `planWaits()`, the test tick, `logHistory()` (with the chat transcript parser, 3e) and the settings functions of the actions section (3f) stay in `server.mjs`. Waits for 3b (all three change `CTX` and the end of `ROUTES`).
   - **3d. The conductor, the lead chats, dash push and the group ledger** — not written yet (ticket #130). The sections group ledger, conductor, lead chats and conductor actions, dash push; the rows `/api/ledger*`, `/api/conductor*`, `/api/lead*`.
   - **3e. Chats** — about 1,300 lines, split in two child plans:
     - **3e-1. Plan usage and the history** — `.plans/done/20261211-112315-dashboard-routes-usage-history.md` (ticket #131). The sections plan usage and the history; the row `/api/usage`. Waits for plan 2.
     - **3e-2. The live session, the chat file check and project chats** — `.plans/done/20261211-140500-dashboard-routes-chat.md` (ticket #132). The sections chat, the live session, the chat file check and project chats; the rows `/api/chat*`, `/api/project-chat*`, `/api/clipboard-image`. Waits for 3e-1.
   - **3f. Settings, the registry and onboarding** — `.plans/done/20261211-150000-dashboard-routes-registry.md` (ticket #133). The sections registry and onboarding and the Shipyard rows; the rows `/api/registry`, `/api/onboarding`, `/api/scan`, `/api/discover`, `/api/add-project`, `/api/launchers`, `/api/mute`, `/api/vscode*`, `/api/app*`.
   - **3g. The server test files** — ticket #150. The tests of `apps/dashboard/test/dashboard.test.mjs`, `watcher.test.mjs` and `conductor.test.mjs` move into files by feature, named as in PR #151 (`<old file>-<feature>.test.mjs`, with one `<old file>-helpers.mjs` per old file), each under about 800 lines. Tests move only: the test count of `npm test` stays the same. Waits for nothing (owner, 2026-12-11).
4. **Page modules: the loader and the first sections** — `.plans/20261206-153220-dashboard-page-modules.md`. The page loads `page/app.js` as a browser module (the entry keeps its name), the server serves it at `/app.js` and each file of `page/js/` at `/js/<file>`, `window.dashboard` (the Shipyard hooks) stays the same, and the insights math moves to `page/js/insights-math.js` with its own unit test file. The markdown renderer moves in plan 5 (it reads the mutable page values `CUR_ISSUES` and `CUR_PR_IMG`). Waits for plan 1 (it adds rows to `ROUTES`); it does not wait for plans 2 and 3.
5. **Page modules: the markdown renderer** — `.plans/20261206-155653-dashboard-page-markdown.md` (ticket #64). `inline()`, `prImgSrc()`, `md()` and `mdLive()` move to `page/js/markdown.js`, with the state object `mdState` (`issues`, `prImg`) in place of `CUR_ISSUES` and `CUR_PR_IMG`; `esc` and `BT` move to `page/js/text.js`. Waits for plan 4.
6. **Page modules: the shell** — `.plans/done/20261211-110422-dashboard-page-shell.md` (ticket #134). The top menu (`page/js/shell/top-menu.js`) and the page switch (`page/js/shell/router.js`). The server serves only flat files of `page/js/` today (`^[a-z0-9-]+\.js$`), so this plan also serves one folder level (`/js/<folder>/<file>`, the same name check for each part). Waits for plan 5.
7. **Page modules: the Stats page** — `.plans/done/20261211-111633-dashboard-page-stats.md` (ticket #135). The shared filter header (`page/js/stats/filters.js`) and one file per panel (`page/js/stats/<panel>.js`); the Insights drawing section of `app.js` (about 480 lines) goes there. Waits for plan 6.
8. **Page modules: the Ship page, the left menu and the plans view** — `.plans/done/20261211-114500-dashboard-page-ship-list.md` (ticket #136). `page/js/ship/left-menu.js`, `page/js/ship/plans.js`, the plan tree. Waits for plan 6.
9. **Page modules: the Ship views** — `.plans/done/20261211-140000-dashboard-page-ship-views.md` (ticket #137). One child plan per view of the left menu, in this order: plan chats and the chat panel (about 770 lines, split again), files and the diff views (Monaco about 520, selected lines about 320, not pushed yet about 155), the PR tabs (the PR body sections and the merged card), sprints, conductor chats, the Checklist (about 1,600 lines, split again). Waits for plan 8.
10. **Page modules: the drawers, settings and the setup guide** — `.plans/done/20261211-113742-dashboard-page-drawers-settings.md` (ticket #138). The Scout and Fleet drawers, the settings panel (about 570 lines), the setup guide and the tour, the alerts. Waits for plan 6.
11. **Page styles** — `.plans/done/20261211-170000-dashboard-page-styles.md` (ticket #139). `app.css` (1,765 lines) split into one CSS file per page area, next to its modules. Waits for plans 7 to 10.
12. **Page modules: the entry rename** — not written yet (ticket #140). A rename of `app.js` to `page/js/main.js`, when most code has left `app.js`. Waits for plans 7 to 11 and 13 to 16.
13. **The event watcher out** — `.plans/done/20261211-190000-dashboard-routes-watcher.md` (ticket #159). The `// ---------- event watcher` section of `server.mjs` moved to `routes/watcher-notify.mjs`, `watcher-conditions.mjs`, `watcher-pr-update.mjs` and `watcher.mjs`; `server.mjs` went from 3,486 to 2,302 lines.
14. **The per-project data out** — `.plans/done/20261211-210000-dashboard-routes-project-data.md` (ticket #160). The `// ---------- per-project data` section and the background summarizer of `server.mjs` moved to `routes/project-plans.mjs`, `project-runs.mjs` and `project-state.mjs`; `server.mjs` went from 2,302 to 1,703 lines.
15. **The GitHub actions and worktrees out** — `.plans/done/20261211-230000-dashboard-routes-gh-worktrees.md` (ticket #161). The sections contracts jump, pull requests, needs-triage issues, PO questions and worktrees outside the plan pipeline of `server.mjs` moved to `routes/plan-actions.mjs`, `gh-lists.mjs` and `worktrees.mjs`. After plans 13 to 15, `server.mjs` is 1,197 lines: the settings, the module builds, the launch queue and git helpers, http, the route table with the context, the page and the startup.
16. **Page modules: the rest of app.js** — not written yet (ticket #162). The favicon mood ring, Mermaid, the run log as chat rows, the session tabs, the Ctrl+Tab switcher, the command palette, the board, the new session sheet and the sticky note of `app.js` (about 2,700 lines) move to modules below `page/js/`, per the target page layout.
17. **Feature folders** — not written yet (ticket #163). Each feature gets one folder `apps/dashboard/features/<name>/` with its server module, its pure helpers, its page module and CSS, and its tests; one list file `features/index.mjs` names the features for the server, the page and the CSS list. Shared code goes to `apps/dashboard/core/`, the hand-run commands to `apps/dashboard/bin/`. To remove a feature: delete its folder and its line in the list. Waits for plans 12 to 16.

## Target page layout (owner, 2026-12-10, chat)

The page plans 6 to 12 move the code into this file layout. Each file stays under about 800 lines (rule in `apps/dashboard/AGENTS.md`).

- **Top menu** — one shared module (`page/js/shell/`), the same on every page.
- **Stats page** (today's Insights, `/insights`) — a shared filter header (range, type, project) that every panel reads, and one module per panel.
- **Ship page** (today's Dashboard, `/dashboard`) — a left menu with the views: plans, plan chats, sprints, conductor chats, files, and more. Each view is its own module folder below `page/js/ship/`.
- Shared leaf modules (`page/js/text.js`, `page/js/markdown.js`) stay at the top of `page/js/`.

## Open decisions

- **UI library.** Ask again after the page split (plans 5 to 10): the owner looks at the bugs of the kind "scroll jumped", "lost my typing" or "text not escaped" since the split. If there are many, a library (for example Preact with htm) can come for one drawer first. Then a second question follows: a copy of the library in the repo (works offline) or a CDN (as Monaco and Mermaid).

## Answered decisions

- **Plan 17: feature folders (owner, 2026-12-11, 1A and 2A).** The owner wants to remove a whole feature by deleting one folder. 1A: one folder per feature with a feature list, not folders per kind of code. 2A: it runs after plans 12 to 16, as file moves of the finished modules.
- **Plans 13 to 16: the code that no plan moved (owner, 2026-12-11, 1A).** After the lanes, `server.mjs` (3,486 lines) and `app.js` (3,896 lines) still held the sections that no plan named. The owner chose to add plans 13 to 16 for them and to run plan 12 (the entry rename) last.
- **Plan 2: where the route modules live.** Taken for the owner in plan 2 (`.plans/20261206-155243-dashboard-server-context.md`, Decisions taken for the owner): a new folder `apps/dashboard/routes/`, because `apps/dashboard/fleet.mjs` (the pure wave helpers) already has the area name.
- **Plan 4: one request or several.** Answered: the owner chose A, serve the module files (recorded in `.plans/20261206-153220-dashboard-page-modules.md`).
- **Plans 3e-1 to 10: how they run (owner, 2026-12-11).** Two lanes run at the same time, each on its own branch, one commit per ticket and one draft PR per lane that closes all its tickets. Server lane: #131 (3e-1), #132 (3e-2), #133 (3f) on `split/server-lane`. Page lane: #134 (6), #135 (7), #136 (8), #137 (9), #138 (10) on `split/page-lane`. #139 (11) and #140 (12) come after both lanes are merged.
- **Plan 8: left menu, file layout only or also a new screen.** Answered (owner, 2026-12-11): A, move the code only. The files follow the target layout below `page/js/ship/`; the screen stays the same. A new left menu screen, if wanted, is its own plan later.
- **Plan 10: a third lane (owner, 2026-12-11, 2A).** Plan 10 (#138) needs nothing from plans 7 to 9, so it runs at the same time on its own branch `split/page-lane-b` (worktree from the #134 commit, because it needs the folder serving of plan 6), with its own draft PR. The page PR that merges second merges `main` first and keeps both sides of `app.js`.
