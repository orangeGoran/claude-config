# Plan: Move onboarding, the registry, the settings actions and Shipyard to route modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 3f)
- **Tickets**: #133
- **Waits for**: plan 2 (the shared server context)

## Goal

The sections registry, onboarding and Shipyard of `apps/dashboard/server.mjs`, with the settings functions of the actions section, move to route modules in `apps/dashboard/routes/`, with `<AREA>_NEEDS` and `<area>Routes(ctx)`, as plans 3a to 3e-2 do. No endpoint changes; nothing changes for the user.

Example, end to end:

1. Today a fix to the mute switch of a project in Settings means a search in `server.mjs` (4,387 lines) for `MUTE`, `saveMute` and the `/api/mute` row.
2. After this plan, `MUTE`, `saveMute`, `mutedNow` and the `/api/mute` row are in `apps/dashboard/routes/registry.mjs` (248 lines); `server.mjs` is 3,480 lines.

## Decisions taken for the owner

- Three modules, so each stays under 800 lines:
  - `routes/onboarding.mjs` (555 lines): onboarding and the rows `/api/onboarding`, `/api/scan` and `/api/add-project`.
  - `routes/registry.mjs` (248): the registry, `discover`, `saveLaunchers`, `MUTE`, `saveMute`, `cleanEntry` and the rows `/api/registry` (GET and POST), `/api/discover`, `/api/launchers` and `/api/mute`.
  - `routes/shipyard.mjs` (182): the boot id, the source hash, Build and install, and the rows `/api/app`, `/api/app/build`, `/api/vscode-dash`, `/api/vscode-project` and `/api/vscode`.
- `server.mjs` keeps thin local names for the registry functions that other sections call (`const allProjects = (...args) => registry.allProjects(...args)`), so the callers do not change.
- `server.mjs` spreads the module rows into `ROUTES` in slices at the places of the old rows, so the route order stays the same.
- The page still gets the boot id and the rings through the fill marks; `server.mjs` reads them from `shipyard.BOOT` and `shipyard.RINGS`.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/server.mjs` — the sections and rows leave; it builds the three modules from `CTX`, checks them with `contextProblems` and spreads their rows into `ROUTES`.
- `apps/dashboard/routes/onboarding.mjs`, `registry.mjs`, `shipyard.mjs` — new.
- `apps/dashboard/test/dashboard-scope-mute.test.mjs`, `dashboard-app-build.test.mjs` — read the moved code from the new files.
- `apps/dashboard/test/routes-onboarding.test.mjs`, `routes-registry.test.mjs`, `routes-shipyard.test.mjs` — new unit tests of the modules.

## Steps

1. Move onboarding and its rows to `routes/onboarding.mjs`. Done.
2. Move the registry, the settings actions and their rows to `routes/registry.mjs`. Done.
3. Move Shipyard and the `/api/app*` and `/api/vscode*` rows to `routes/shipyard.mjs`. Done.
4. Add the unit test files. Done.

## How to verify

- `node --test --test-timeout=600000` on the app-build, fast-lane, launch, projects, router, runs, scope-mute, state, route-modules, routes-*, watcher-*, page-pr-modules and dashboard-chat test files: 401 tests, 401 pass.
- `node --test apps/dashboard/test/routes-onboarding.test.mjs apps/dashboard/test/routes-registry.test.mjs apps/dashboard/test/routes-shipyard.test.mjs apps/dashboard/test/dashboard-route-modules.test.mjs`: 15 tests, 15 pass.
- The full suite runs once at the end of the lane.

## Open items

- `server.mjs` is still 3,480 lines; the parent plan names the next steps.
