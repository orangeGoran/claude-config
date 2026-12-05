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
- **No UI library now.** No Preact, Lit or similar. The page keeps its own drawing code (`innerHTML`, `esc()`, the scroll and focus fixes). Look at it again after plan 5 (see Open decisions).
- **Server first.** Plan 1 is the server route table; the owner agreed to the order "server router, then page modules" in the chat.
- **One area at a time.** Each plan moves one area or a few small areas, so each PR is small and the full test suite proves that nothing changed.

## Plans, in order

1. **The route table** — `.plans/20261205-210714-dashboard-route-table.md`. A pure router module (`apps/dashboard/router.mjs`) and one route table in `server.mjs` that replaces the `if (url.pathname === …)` chain of the request handler. The handlers stay in `server.mjs`. No endpoint changes, except that an unknown path always answers 404.
2. **The shared server context and the first areas out** — not written yet. A context object that a route module gets from `server.mjs` (the `json()` helper, `projByName()`, the registry and the state reads), in the same way `CONDUCTOR_IO` gives file access to `conductor.mjs` today. Then the Scout and Fleet rows and their functions move into their own modules. Waits for plan 1.
3. **The other server areas out** — not written yet. One plan per area when it is written: chats, pull requests and local changes, sprints and the conductor, the launch queue and runs, settings and the registry. Waits for plan 2 (it uses its context).
4. **Page modules: the loader and the first sections** — not written yet. The page loads `page/js/main.js` as a browser module, the server serves the files of `page/js/`, `window.dashboard` (the Shipyard hooks) stays the same, and the pure sections move first (the markdown renderer, the insights math) with unit tests under `node --test`. The page test harnesses that read the text of `app.js` (`dashboard.test.mjs`, `watch.test.mjs`, `pr-update.test.mjs`, `apps/plans-mac/test/build.test.mjs`) change with it. It does not wait for plans 2 and 3 (other files).
5. **Page modules: the other sections** — not written yet. One plan per group of sections (drawers, chat panel, PR tabs, settings and the setup guide). Waits for plan 4.

## Open decisions

- **UI library.** Ask again after plan 5: the owner looks at the bugs of the kind "scroll jumped", "lost my typing" or "text not escaped" since the split. If there are many, a library (for example Preact with htm) can come for one drawer first. Then a second question follows: a copy of the library in the repo (works offline) or a CDN (as Monaco and Mermaid).
- **Plan 2: where the route modules live.** Flat next to the other modules in `apps/dashboard/` (as `sprints.mjs` and `conductor.mjs`), or in a new folder such as `apps/dashboard/routes/`. Ask when plan 2 is written.
- **Plan 4: one request or several.** Today the server inlines `app.js` into the page, so the page is one request (`PAGE` in `server.mjs`). Browser modules are separate requests. Ask when plan 4 is written: serve the module files, or join them into the page at startup.
