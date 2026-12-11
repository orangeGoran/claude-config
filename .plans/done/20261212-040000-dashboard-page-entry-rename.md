# Plan: Rename the page entry app.js to page/js/main.js

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 12)
- **Tickets**: #140
- **Waits for**: nothing (plans 7 to 11 and 13 to 16 are merged)

## Goal

The page entry `apps/dashboard/page/app.js` (772 lines after #162: the page state, the `init*` calls, the shared helpers, the first load and the tick) moves to `apps/dashboard/page/js/main.js`, next to the modules it starts. No endpoint goes away; nothing changes for the user.

Example, end to end:

1. Today `page.html` loads `/app.js`, and `app.js` imports `./js/shell/palette.js`.
2. After this plan `page.html` loads `/js/main.js`, and `main.js` imports `./shell/palette.js`. A tab that still asks for `/app.js` gets `import '/js/main.js';` and starts the same page.

## Decisions taken for the owner

- The browser resolves the relative imports of `main.js` from the URL it loaded the script from, so `main.js` is served at `/js/main.js`. The server fills it with the same marks (`/*@...*/`: the icon, the boot id, the rings, the chat modes, the lead slug) as before, and serves only the filled text: the page-module list leaves out the raw `main.js`.
- `GET /app.js` stays and answers the one-line module `import '/js/main.js';` with the same JavaScript content type and `no-cache` header, so no endpoint goes away and an open page from before the restart still starts.
- Comments and docs that named `app.js` as the page entry name `page/js/main.js`; plan files, validation reports and changelog entries keep their history.

## Hard rules

- No behaviour change, no endpoint removed.
- No new npm dependency, no build step.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/page/app.js` → `apps/dashboard/page/js/main.js` (`git mv`; imports `./js/<x>.js` → `./<x>.js`).
- `apps/dashboard/page/page.html` — loads `/js/main.js`.
- `apps/dashboard/routes/page.mjs`, `apps/dashboard/server.mjs` — fill and serve `js/main.js`; `/app.js` answers the import line.
- Comments in `apps/dashboard/page/js/*.js`, `apps/dashboard/routes/*.mjs`, `apps/plans-mac/src/main.swift`; docs `AGENTS.md`, `apps/dashboard/AGENTS.md`, `apps/plans-mac/AGENTS.md`, `docs/plans-dashboard.md`, `.claude/bootstrap.json`.
- Tests that read the page entry read `page/js/main.js` or `GET /js/main.js`; `routes-page.test.mjs` checks that `/js/main.js` is the filled entry and `/app.js` the import line.

## Steps

1. Rename the entry and fix its imports. Done.
2. Serve `/js/main.js` filled and keep `/app.js` as the import line. Done.
3. Update the comments, the docs and the tests. Done.

## How to verify

- `node --test` on every test file that reads the page code: all pass.
- A test dashboard (port 4913) from this branch, loaded in headless Chromium: no page error, the side list shows the plans; `/js/main.js` is served filled (no `/*@` mark left) as `text/javascript`, and `/app.js` answers `import '/js/main.js';`.
- The start fix of PR #180 (merged into this branch) is in `main.js`; its early-read test in `page-modules-c.test.mjs` reads `page/js/main.js`.
- The full suite runs once at the end of the lane.

## Open items

- After merge: `git pull` and `npm run restart` in the main checkout.
