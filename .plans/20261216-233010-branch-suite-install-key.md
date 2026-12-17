# Plan: Branch suite install key covers the install command and the submodule commits

- **Base**: main
- **Tickets**: [#340](https://github.com/orangeGoran/claude-config/issues/340)
- **Sprint**: night-1217
- **Lane**: full (R1 size: 9 files, limit 4)

## Goal

The branch suite runs the install step again when the install command changes or a submodule moves to another commit, as the test worker does today. One shared helper in `apps/dashboard/core/install-step.mjs` builds the install key for both, so the two keys cannot drift apart again.

Example (made-up repo `acme-web`, base `main`): the suite of `main` ran at 10:00 with `stack.installCmd` `pnpm install`; its saved key covers `pnpm install`, the blob ids of `package.json` and `pnpm-lock.yaml`, and `git submodule status --recursive` (` 3f2a… libs/ui`; an up-to-date submodule line starts with a space). At 10:30 a PR moves `libs/ui` to `9c1d…` and nothing else. Today the 11:31 run sees the same blob ids, skips the install, and tests `libs/ui` against packages that were installed for the old commit. With this plan the key differs, so the run calls `pnpm install` first. The same happens when the owner changes `stack.installCmd` to `pnpm install --frozen-lockfile`.

## Context

- Defect checked on `origin/main` (fetched in this session): `apps/dashboard/features/test-line/branch-suite.mjs` → `installIn()` builds `blobs` only from `git rev-parse HEAD:<file>` of each file of `installStep().files` and calls `installKey(blobs)`. `apps/test-worker/worker.mjs` → `installIn()` builds `list` from the trimmed `stack.installCmd`, the sha1 of each key file's bytes, and `git submodule status --recursive` with the `(describe)` part removed, then calls the same `installKey()` of `core/install-step.mjs`. So only the branch suite has the defect.
- Order in the branch suite: `ensureSuiteTree()` runs `submodules()` (`git submodule update --init --recursive`) before `installIn()`, so `git submodule status --recursive` in the suite worktree shows the commits of the tip.
- `branch-suite-core.mjs` re-exports `installKey` of `core/install-step.mjs`; `branch-suite.mjs` imports it from there; `branch-suite-core.test.mjs` checks the re-export.
- Ticket source: pipeline run of [PR #339](https://github.com/orangeGoran/claude-config/pull/339), finding F4.
- Old data: each saved `installKey` in `~/.claude/pipeline-dashboard/suite/<project>.json` is a key of the old form. After this change no saved key matches, so each suite worktree runs its install step once more on its next run (the ticket names this cost). No migration: a mismatch only means one more install. The test worker keys do not change (D2).
- Overlap check: `.plans/20261216-230014-revert-checks-no-full-suite.md` (#290) changes only test-review templates and their tests; `.plans/20261216-231331-stale-tests-and-client-name-cleanup.md` changes page tests, the ship self-test, `plan-rows.js` and the example projects file. Neither touches a file of this plan.
- Open decisions this plan does not take: none.

## Decisions taken for the owner

- **D1 — One shared key builder.** `core/install-step.mjs` gets `installKeyOf(line, entries, subStatus)` = `installKey([line, ...entries, subLines(subStatus)])` and `subLines(text)` (the worker's rule, byte for byte: drop the ` (describe)` part of each line, trim only the line end so the leading status character (space, `+`, `-`, `U`) stays, drop empty lines, join with new lines). `installStep()` returns the trimmed command line as `line`. Both `installIn()` functions call `installKeyOf()`. Reason: AGENTS.md "Follow the existing pattern" and "search sibling code": the worker already has the right rule; copying it into the branch suite would let the two drift again.
- **D2 — The worker key value stays the same.** `installKeyOf(step.line, entries, subs)` gives the same string list as the worker builds today (the trimmed command, the file entries, the joined submodule lines), so warm worker folders keep their `.install-key` files and do not install again. A unit test pins it with a fixed sha1 computed with the `origin/main` worker rule (Tests).
- **D3 — The branch suite keeps blob ids as its file entries.** The suite worktree is a clean checkout of the tip, so `HEAD:<file>` blob ids identify the files as well as the worker's byte hashes; keeping them changes the fewest lines. Reason: the ticket is about the missing command and submodules, not the file part.
- **D4 — No submodules gives an empty part; a failed read stops the run.** With no `.gitmodules` in the worktree, the submodule part is the empty string, as in the worker. In the branch suite, a failed `git submodule status --recursive` read gives `{ key: null, stopped: stopped('cannot read the submodule status') }` from `installIn()`: no install, no suite run, the saved `installKey` becomes null (as a failed install does today), and the tip is due again. Reason: a fixed failure text as a key part would be saved after a good install and would match the next failed read, so a submodule change could skip the install. The worker's own failed read (its `git()` gives empty output) is outside this ticket: follow-up ticket #356.
- **D5 — Accept one install per suite worktree after the upgrade.** No key migration. Reason: an old key cannot be turned into a new one without the old command and submodule state, and one extra install is cheap next to a wrong test result.
- **D6 — The re-export goes.** `branch-suite-core.mjs` no longer re-exports `installKey`; `branch-suite.mjs` imports `installKeyOf` from `core/install-step.mjs` (it already imports `installStep` from there), and the re-export assert of `branch-suite-core.test.mjs` goes with it. Reason: no other user of the re-export (grep `installKey` in `apps/dashboard/features/test-line/`).

## Hard rules

- Restart after dashboard changes: `apps/dashboard/core/install-step.mjs` and `apps/dashboard/features/test-line/` change; the server imports them. The run is in a worktree, so its report lists `npm run restart` under Open items. A running test worker gets the change at its next start (`npm run worker`); its key value does not change (D2).
- No npm dependencies: Node built-ins only (`node:crypto` is already used).
- Public repo: no private data: tests use made-up values (`acme-web`, `pnpm install`, `libs/ui`, fake commit ids).
- Global rules affect every project: not touched; no `skills/`, template or root `CLAUDE.md` change.
- Never stop processes by name: no process is stopped; the tests use the fakes of `branch-suite-helpers.mjs` and the worker fixtures.
- Tests for logic changes: new cases in `apps/dashboard/test/install-step.test.mjs` and `apps/dashboard/features/test-line/branch-suite.test.mjs`; the existing worker tests in `apps/test-worker/test/warm-folders.test.mjs` prove D2.
- Docs: current state only: the **Where** item of **Branch suites** in `docs/plans-dashboard.md` says what makes the install run.

## Contracts

- `installStep()` result gets the field `line` (the trimmed command line). Consumers: `branch-suite.mjs`, `worker.mjs`, and `installStep` tests in `apps/dashboard/test/install-step.test.mjs` (they read named fields; a deep-equal on the whole result would change: checked below).
- New exports `installKeyOf()` and `subLines()` of `core/install-step.mjs`.
- The saved `installKey` value of the suite state changes form (D5).

## Reference implementation

- Closest existing pattern: `installIn()` of `apps/test-worker/worker.mjs` (the right key rule) and `installIn()` of `apps/dashboard/features/test-line/branch-suite.mjs` (the code to fix).
- Files read end to end: `apps/dashboard/core/install-step.mjs`; `installIn()`, `submodules()`, `ensureSuiteTree()` start and `jobBody()` of `branch-suite.mjs`; `installIn()` of `worker.mjs`; the `installKey` re-export of `branch-suite-core.mjs`; the install tests of `branch-suite.test.mjs` (`install: runs on a new worktree…`, `install: with no stack.manifest…`, `worktree: a .gitmodules file runs the submodule update…`); `gitCall()` and `fill()` of `branch-suite-helpers.mjs`; `apps/dashboard/test/install-step.test.mjs`; the test `a moved submodule tag does not install again` of `apps/test-worker/test/warm-folders.test.mjs`; the **Branch suites** section of `docs/plans-dashboard.md`.
- Mirror: the list building and the `(describe)` rule of the worker's `installIn()` → `installKeyOf()` and `subLines()`; the worker's `.gitmodules` check → the same check in the branch suite's `installIn()`.
- Deviations: the branch suite reads the submodule status with `ctx.gitRaw(wt, ['submodule', 'status', '--recursive'])` (its git runner), the worker with its own `git()` — reason: each side keeps its own git environment. The branch suite keeps blob ids (D3).

## Affected files

- `apps/dashboard/core/install-step.mjs` — modified: installStep returns line; new installKeyOf and subLines.
- `apps/dashboard/features/test-line/branch-suite.mjs` — modified: installIn builds the key with installKeyOf, the command line and the submodule status; imports installKeyOf from core/install-step.mjs.
- `apps/dashboard/features/test-line/branch-suite-core.mjs` — modified: the installKey re-export goes.
- `apps/dashboard/features/test-line/branch-suite-core.test.mjs` — modified: the installKey test and its import go.
- `apps/dashboard/features/test-line/branch-suite-helpers.mjs` — modified: the fake git answers submodule status --recursive from o.subs.
- `apps/dashboard/features/test-line/branch-suite.test.mjs` — modified: new install cases.
- `apps/test-worker/worker.mjs` — modified: installIn uses installKeyOf and subLines.
- `apps/dashboard/test/install-step.test.mjs` — modified: line, installKeyOf and subLines cases.
- `docs/plans-dashboard.md` — modified: the Where item of Branch suites.
- `changelog.d/20261216-branch-suite-install-key.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `branch-suite.mjs` and `worker.mjs` already import from `core/install-step.mjs`; only the imported names change.

## Breaking changes

- `installStep()`: one new field. `apps/dashboard/test/install-step.test.mjs` deep-equals one whole result (the case with `installCmd: '  pnpm install  --frozen-lockfile '`): its expected object gets `line: 'pnpm install  --frozen-lockfile'` (trimmed ends, inner spaces kept, as the worker's `String(installCmd).trim()`). Its other cases read named fields.
- `installKey` re-export of `branch-suite-core.mjs` goes (D6): its only users are `branch-suite.mjs` and `branch-suite-core.test.mjs`, both changed here.
- `installKey()` itself does not change: the pinned value `bec09…` of `install-step.test.mjs` stays.
- The saved suite keys stop matching once (D5).

## Steps

1. In `apps/dashboard/core/install-step.mjs`: `installStep()` adds `line` (the trimmed command line) to its result; add `subLines(text)` and `installKeyOf(line, entries, subStatus)` after `installKey()`, with doc comments in ASD-STE100 and the Goal example. Update the file's head comment and the `installStep()` example (it shows the whole result, so it gets `line`). In `install-step.test.mjs`, the pinned `installKey()` test keeps its value but its name and comment no longer say that the saved branch-suite keys stay valid (D5). Add the cases to `apps/dashboard/test/install-step.test.mjs` and run `node .claude/scripts/check-slot.mjs one apps/dashboard/test/install-step.test.mjs`.
2. In `apps/test-worker/worker.mjs` `installIn()`: build the key with `installKeyOf(step.line, entries, subs)`, where `subs` is the raw `git submodule status --recursive` output (or `''` with no `.gitmodules`) and `subLines()` does the `(describe)` rule; remove the inline list code and keep the doc comment true. The import from `../dashboard/core/install-step.mjs` changes from `installKey` to `installKeyOf` (with `installStep`). Run `node .claude/scripts/check-slot.mjs one apps/test-worker/test/warm-folders.test.mjs` (the install tests and `a moved submodule tag does not install again` must pass unchanged).
3. In `apps/dashboard/features/test-line/branch-suite-helpers.mjs` `gitCall()`: answer `submodule status --recursive` with `ok(o.subs)` (new field `subs: ''` in `o`); document it.
4. In `apps/dashboard/features/test-line/branch-suite.mjs` `installIn()`: after the blob loop, read the submodule status when `.gitmodules` exists in `wt` (`ctx.gitRaw(wt, ['submodule', 'status', '--recursive'])`; a failed read returns the D4 stop), then `const key = installKeyOf(step.line, blobs, subs)`. Import `installKeyOf` from `../../core/install-step.mjs`; drop `installKey` from the `branch-suite-core.mjs` import. Update the doc comment of `installIn()` (the key now covers the command and the submodule commits).
5. In `apps/dashboard/features/test-line/branch-suite-core.mjs` remove the `installKey` re-export and its comment, and the words about the install key in the file's head comment; in `branch-suite-core.test.mjs` remove the `installKey` test and the `installKey` and `coreInstallKey` imports. Run `node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-core.test.mjs`.
6. Add the new cases to `apps/dashboard/features/test-line/branch-suite.test.mjs` (Tests below; 677 lines today by `grep -c ""`, so it stays under about 800 lines; if it would not, the new cases go into a new `branch-suite-install.test.mjs` in the same folder) and run `node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite.test.mjs`.
7. Docs: in `docs/plans-dashboard.md` **Branch suites** → **Where**, the sentence "The install command of `.claude/bootstrap.json` runs only when the worktree is new or a manifest or lock file changed." becomes "The install command of `.claude/bootstrap.json` runs only when the worktree is new, or the install command, a manifest or lock file, or a submodule commit changed (the test workers check the same things). With an install command and its manifest in the worktree, a failed read of the submodule status stops the run."
8. Release note: `/changelog-entry` writes `changelog.d/20261216-branch-suite-install-key.yaml`; run `node .claude/scripts/changelog-validate.mjs --base origin/main` (it must print `PASS`).
9. The run report lists under Open items: `npm run restart` after the merge; restart the test workers when convenient (no key change, D2).

## Tests

### Unit tests

- `apps/dashboard/test/install-step.test.mjs`:
  - The existing deep-equal case gets `line: 'pnpm install  --frozen-lockfile'` (ends trimmed, the inner double space kept, so the worker key stays, D2).
  - `subLines()`: `' 3f2a… libs/ui (v1.2)\n+9c1d… libs/x\n\n'` → `' 3f2a… libs/ui\n+9c1d… libs/x'` (the describe part goes, the leading space and `+` stay, empty lines go); `''` → `''`.
  - Worker key pin (D2): `installKeyOf('pnpm install  --frozen-lockfile', ['none:pnpm-lock.yaml'], ' 1111111111111111111111111111111111111111 libs/ui (v1)\n')` is `'c5a03cae533205cc9a0e5bd5fb6f41ad61412fce'`, the sha1 that the `origin/main` worker rule gives for the list `['pnpm install  --frozen-lockfile', 'none:pnpm-lock.yaml', ' 1111111111111111111111111111111111111111 libs/ui']` (measured with `node -e` and `crypto.createHash('sha1')` in the planning session). It fails when `subLines()` trims the leading space or the command loses its inner double space.
  - Another command, another entry or another submodule commit gives another key; only another describe part gives the same key.
  - The pinned `installKey()` value `bec09…` stays (the existing test).
- `apps/dashboard/features/test-line/branch-suite.test.mjs` (with `setup({ boot })` and `t.o.subs`):
  - Command change: after a first run, `t.o.boot.stack.installCmd` becomes `pnpm install --frozen-lockfile` and the test calls `t.fill(t.wtOf('main'))` (`fill()` runs only on `worktree add`, so the worktree's `.claude/bootstrap.json` must be written again) → the next run installs again with the new args. Fails without step 4 (today the blob ids are the same).
  - Submodule change: a `boot` with `installCmd: 'pnpm install'` plus the test commands, and the `.gitmodules` `git` override of the existing submodule test; `t.o.subs = ' 3f2a… libs/ui (v1)\n'`; first run installs; same subs → no install; `t.o.subs = ' 9c1d… libs/ui (v1)\n'` → installs again; only the describe part changes (`(v2)`) → no install. Fails without step 4.
  - No `.gitmodules`: no `submodule status` call in `t.calls.git`, and the existing install test keeps its counts (a regression guard; it passes without the fix).
  - A failed `submodule status` read (`git` override answers `bad()`) → `stopped` with reason `cannot read the submodule status`, no `pnpm` call, no suite run, saved `installKey` null, `main(t).tip` keeps its old value (the tip is due again); two failed reads in a row with a submodule change between them never skip an install after the next good read. Fails without step 4.

### End-to-end tests

- None: the project has no HTTP end-to-end suite (AGENTS.md: Test (end to end) is not available yet), and no endpoint changes. The worker's real-git tests in `apps/test-worker/test/warm-folders.test.mjs` cover the worker side.

### Harness constraints

- The branch suite tests use the fake git of `branch-suite-helpers.mjs`, so a real `git submodule status` output shape is not proven there; the worker test `a moved submodule tag does not install again` runs real git with a real submodule and proves `subLines()` on the real shape after step 2.

### AI output

- None.

## Browser test

- None — no screen changes; the change is in the server's suite runner and the worker.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/install-step.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-core.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/warm-folders.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
grep -n "submodule commit changed" docs/plans-dashboard.md
node .claude/scripts/check-slot.mjs full
```
