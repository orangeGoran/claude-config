# Plan: Sprint edit gets the guarded write from its caller, not from the conductor

- **Base**: main
- **Tickets**: #430
- **Sprint**: run-start-fixes
- **Lane**: fast

## Goal

The test `feature imports outside their folders are listed` in `apps/dashboard/test/features.test.mjs` fails on `main`: `features/sprints/sprint-edit.mjs` imports `writeIfUnchanged` from `features/conductor/conductor.mjs`, and `KNOWN_USES` has no pair for it. This plan removes that import: `sprintEdit()` gets the guarded write as one more dependency from its caller `features/sprints/routes.mjs`, which already has the listed pair `'features/sprints/routes.mjs': ['conductor']`. The test becomes green with no new `KNOWN_USES` entry. It serves the feature-folder rule of `apps/dashboard/AGENTS.md` ("the list only gets shorter").

## Context

- Parent plan sections: none. This is a stale-test fix of sprint run-start-fixes (ticket #430, found by the run of PR #429).
- Root cause: commit 9f4be26b (`feat(sprints): edit the sprint file in the dashboard`) wrote the new handler of POST /api/sprint/text in the new file `features/sprints/sprint-edit.mjs` (in `routes.mjs` it only removed `sprintOpen` and added the `sprintSave` line), and gave the new file its own `import { writeIfUnchanged } from '../conductor/conductor.mjs'`. The commit did not touch `apps/dashboard/test/features.test.mjs`, so the import scan fails on the new pair `features/sprints/sprint-edit.mjs` → `conductor` (`git show --stat 9f4be26b`).
- Evidence for the decision (fault or new allowed use):
  - The use is not new for the sprints feature. `features/sprints/routes.mjs` imports `noteRecover, writeIfUnchanged` from the conductor and calls `writeIfUnchanged(ctx.ledgerNow().CONDUCTOR_IO, …)` five times for the other sprint writes (propose, status, deadline, engines, add ticket); its pair is listed in `KNOWN_USES` under "Server routes and feature builders use conductor helpers".
  - `sprint-edit.mjs` uses exactly the same function with the same arguments (`writeIfUnchanged(ctx.ledgerNow().CONDUCTOR_IO, s.file, s.stamp, text)`), and it already gets its other outside parts from the caller: `sprintEdit(ctx, { load, projectErrors })`. The sibling `sprintBranch(ctx, { load })` in `features/sprints/sprint-branch.mjs` uses the same dependency-in-the-second-argument pattern.
  - `apps/dashboard/AGENTS.md` says the `KNOWN_USES` list "only gets shorter", and a pair is for "a use that is still needed". The use is not needed in this file: the caller can pass the function.
  - Conclusion: the import is a fault of the split, not a new allowed use. The fix moves the import's work to the caller (dependency injection), and does not add a `KNOWN_USES` entry.
- Decisions taken for this plan: see "Decisions taken for the owner".
- Open decisions this plan does not take: none.
- Old data: none. The change moves an import; no stored data changes.

## Decisions taken for the owner

- Pass `writeIfUnchanged` into `sprintEdit()` as a `write` dependency from `features/sprints/routes.mjs`, instead of a new `KNOWN_USES` pair or a move of `writeIfUnchanged` to `core/` — the caller already has the listed conductor pair, the file already takes `load` and `projectErrors` this way, and the `KNOWN_USES` list must not grow. A move to `core/` would touch the conductor, its helpers and its tests for no extra gain.
- Release note: one `audience: internal` entry, as `changelog.d/20261217-stale-tests-and-client-name.yaml` did for an earlier stale-test fix — the change has no user effect, but the precedent gives such fixes an entry.

## Hard rules

- Restart after dashboard changes: `features/sprints/` is dashboard server code. The run is in a worktree, so its report lists `npm run restart` under Open items for after the merge.
- No npm dependencies: not touched; no package is added.
- Public repo: no private data: the test data stays made up (group `acme`, sprint `demo`).
- Global rules affect every project: not touched; no change to the root CLAUDE.md or `skills/`.
- Never stop processes by name: not touched; no step stops a process.
- Tests for logic changes: `features/sprints/sprint-edit.test.mjs` passes the new `write` dependency and gets a case that a refused write gives 409; `apps/dashboard/test/features.test.mjs` turns green and proves the import is gone.
- Docs: current state only: no doc names the import; `docs/plans-dashboard.md` describes the dialog, not the import, so it does not change.

## Contracts

None. POST /api/sprint/text keeps its body and its answers.

## Reference implementation

- Closest existing pattern: the dependencies of `sprintEdit(ctx, { load, projectErrors })` and `sprintBranch(ctx, { load })`, built in `sprintsRoutes()` of `features/sprints/routes.mjs`.
- Files read end to end: `apps/dashboard/features/sprints/sprint-edit.mjs`, `apps/dashboard/features/sprints/sprint-edit.test.mjs`, the `KNOWN_USES` list and the scan test in `apps/dashboard/test/features.test.mjs`, the 9f4be26b diff of `apps/dashboard/features/sprints/routes.mjs`.
- Mirror: the `load` dependency → the new `write` dependency of `sprintEdit()`; the `sprintSave` line in `sprintsRoutes()` → the same line with `write: writeIfUnchanged`.
- Deviations: none.

## Affected files

- `apps/dashboard/features/sprints/sprint-edit.mjs` — modified: no conductor import; sprintEdit() takes write from its second argument
- `apps/dashboard/features/sprints/routes.mjs` — modified: the sprintSave line passes write: writeIfUnchanged
- `apps/dashboard/features/sprints/sprint-edit.test.mjs` — modified: world() passes a write function; a new case for a refused write
- `changelog.d/20261220-sprint-edit-conductor-import.yaml` — new: the internal release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `writeIfUnchanged` stays exported by `features/conductor/conductor.mjs` and stays imported by `features/sprints/routes.mjs` (line 30, `import { noteRecover, writeIfUnchanged } from '../conductor/conductor.mjs'`).

## Breaking changes

- `sprintEdit(ctx, deps)` of `features/sprints/sprint-edit.mjs` gets a required `deps.write`. Its consumers (`grep -rn "sprintEdit(" apps/dashboard`): `features/sprints/routes.mjs` (the `sprintSave` line) and `features/sprints/sprint-edit.test.mjs` (`world()`). Both change in this plan. No other consumer.

## Steps

1. In `apps/dashboard/features/sprints/sprint-edit.mjs`: remove the line `import { writeIfUnchanged } from '../conductor/conductor.mjs';`. Change the signature to `export function sprintEdit(ctx, { load, projectErrors, write })`, and the write call to `if (!write(ctx.ledgerNow().CONDUCTOR_IO, s.file, s.stamp, text)) return no(409, 'sprint changed, try again');`. Add to the doc comment of `sprintEdit()`: "`write(io, file, stamp, text)` is writeIfUnchanged() of the conductor (the caller passes it, so this file imports no other feature); it gives false when the file changed since `stamp`."
2. In `apps/dashboard/features/sprints/routes.mjs`, `sprintsRoutes()`: change the `sprintSave` line to `const sprintSave = sprintEdit(ctx, { load: loadSprints, projectErrors: (g, t) => …, write: writeIfUnchanged });` (keep the `projectErrors` function as it is). The import on line 30 stays.
3. In `apps/dashboard/features/sprints/sprint-edit.test.mjs`, `world()`: add a `write(io, f, stamp, text)` function that writes `text` with `io.write(f, text)` and gives true only when `io.stat(f)` has the same `size` and `mtimeMs` as `stamp` (else false, no write), and keep a `writes` counter; pass it as `write` to `sprintEdit()` and return `writes` from `world()`. Remove the `remove`, `rename` and `link` entries of the `io` object (only writeIfUnchanged() used them; the fake uses only `io.write` and `io.stat`), and remove `unlinkSync`, `renameSync` and `linkSync` from the `node:fs` import. Do not import the conductor (a test in the sprints folder that imports the conductor is a new `KNOWN_USES` pair).
4. In the same file: add the test `sprintEdit: a write that the guard refuses gives 409 and keeps the file`. It builds a `world()` whose `write` always gives false, saves a good edit, and checks `{ code: 409, body: { error: 'sprint changed, try again' } }` and that the file text is still `TEXT`. In the first test, check that the no-change save (`text === s.text`) does not call `write` (the counter stays the same).
5. Run `/changelog-entry`: one file `changelog.d/20261220-sprint-edit-conductor-import.yaml`, `kind: fixed`, `audience: internal`, `scope: tests`, no `customer` key. Summary: the feature-import test of the dashboard is green again; the sprint edit save gets the guarded write from the sprint routes and imports no other feature.

## Tests

### Unit tests

- `apps/dashboard/test/features.test.mjs` → `feature imports outside their folders are listed`: fails today with `features/sprints/sprint-edit.mjs imports conductor`; passes after step 1. It also fails with `stale known use` if a later change adds a pair that is not used, so no `KNOWN_USES` change is allowed in this plan.
- `apps/dashboard/features/sprints/sprint-edit.test.mjs` → the two existing `sprintEdit` tests keep passing with the injected `write` (good edit, base mismatch 409, Status 409, new error 409, bad requests 400, 404, the added new line).
- New: `sprintEdit: a write that the guard refuses gives 409 and keeps the file` — proves that `sprintEdit()` calls the injected `write` and answers its false with 409. It fails when step 1 keeps the old direct call (the injected fake is not used and the save gives 200).
- New check in the first test: a save with the same text gives 200 and calls no `write`.
- `apps/dashboard/features/sprints/conductor-sprints-b.test.mjs` (the POST /api/sprint/text server cases: the good saves and the check of the saved file text) keeps passing: it proves that `routes.mjs` passes the real `writeIfUnchanged`. `apps/dashboard/features/sprints/routes-sprints.test.mjs` only lists the route name `POST /api/sprint/text`; it keeps passing and proves that the route stays registered.

### End-to-end tests

- None new. The endpoint POST /api/sprint/text does not change; its server cases in `apps/dashboard/features/sprints/conductor-sprints-b.test.mjs` (a good save, 404, 400, the refusals) run as they are and prove the wiring of step 2.

### Harness constraints

None. The unit test uses a real temp folder; the server test starts a real test dashboard.

### AI output

None.

## Browser test

None — no screen changes; the ✎ Edit dialog and its answers stay the same, and the server test covers the endpoint.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/sprint-edit.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/routes-sprints.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/conductor-sprints-b.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```

The first command fails on `main` today (checked in this session: `✖ feature imports outside their folders are listed`, `features/sprints/sprint-edit.mjs imports conductor`).
