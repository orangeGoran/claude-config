# Plan: Move the page shell (top menu, page switch, project scope pick) to browser modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 6)
- **Tickets**: #134
- **Waits for**: plan 5 (the markdown renderer), merged

## Goal

The shell of the dashboard page moves out of `apps/dashboard/page/app.js` into browser modules in `apps/dashboard/page/js/shell/`, and the server serves one folder level below `page/js/`. No endpoint changes; the screen stays the same.

Example, end to end:

1. Today a fix to the Ship | Stats switch or the project picker means a search in `app.js` (9,785 lines).
2. After this plan, the page switch is in `page/js/shell/router.js`, the header in `page/js/shell/top-menu.js` and the project picker in `page/js/shell/scope.js` and `scope-menu.js`. The browser asks for `/js/shell/router.js`, and the server sends the file. `app.js` is 9,406 lines.

## Decisions taken for the owner

- Four modules, so each one holds one part of the shell: `router.js` (the page switch), `top-menu.js` (the header wiring, the clock and the usage), `scope.js` (the pure scope helpers, testable in Node), `scope-menu.js` (the project picker).
- A module gets the values of `app.js` through an init function with getters and setters (`initRouter`, `initTopMenu`, `initScopeMenu`). Page state that both sides write is one exported object (`routerState`), as `mdState` of `markdown.js` is.
- The server reads the list of module files once at start: the files of `page/js/` and of each folder one level below it. A path that is not in the list (a deeper path, `..`, a bad name) gets 404.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency, no build step.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/page/app.js` — the shell code leaves; it imports the four modules and calls their init functions.
- `apps/dashboard/page/js/shell/router.js`, `top-menu.js`, `scope.js`, `scope-menu.js` — new.
- `apps/dashboard/server.mjs` — `PAGE_MODULES` also lists the files one folder level below `page/js/`.
- `apps/dashboard/test/dashboard-*.test.mjs` — the harnesses that cut the moved code out of `app.js` read the new module files; tests for the nested module paths.
- `apps/dashboard/test/scope.test.mjs` — new unit tests of `scope.js`.

## Steps

1. Serve `/js/<folder>/<file>.js`; move the page switch to `shell/router.js`. Done.
2. Move the header wiring to `shell/top-menu.js`. Done.
3. Move the project scope helpers to `shell/scope.js` and the picker to `shell/scope-menu.js`. Done.
4. Add the unit test file of `scope.js`. Done.

## How to verify

- Related tests on the branch: every `dashboard-*.test.mjs` and the page module unit tests pass (253 tests, 0 fail, before the unit test file).

## Open items

- None.
