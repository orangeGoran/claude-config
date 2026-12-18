# Plan: plan-lanes knows apps/test-worker/ and apps/ab-test/

- **Base**: main
- **Tickets**: #376
- **Sprint**: night-1217
- **Lane**: full

## Goal

plan-lanes places a plan that changes only files under `apps/test-worker/` or `apps/ab-test/`. Today it excludes such a plan as "names no code files", so the dashboard preflight refuses it. Example: plan `20261216-232519-worker-job-status-page` (#344) did not start ("plan-lanes cannot place the plan: unresolved apps/test-worker/page.mjs, …").

## Context

- Root cause: FOOTPRINT_ROOTS in the CONFIG block of `.claude/scripts/plan-lanes.mjs` and `layout.folders` in `.claude/bootstrap.json` list `apps/dashboard/`, `apps/scout/` and `apps/plans-mac/`, but not `apps/test-worker/` (16 tracked files, `git ls-files apps/test-worker`) or `apps/ab-test/` (23 tracked files, `git ls-files apps/ab-test`). isFootprint() takes only paths under a root, so the tracked files there are not hard, and resolveName() leaves a new file there unresolved. A plan with no other hard file is excluded. Earlier test-worker plans were placed only because they also edited `docs/roadmap.md` (a hard doc) or `apps/dashboard/` files.
- The template `skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs` has `const FOOTPRINT_ROOTS = @@LANES_ROOTS@@;`, and render.mjs makes LANES_ROOTS from `layout.folders` plus `docs/`, `scripts/`, `.github/`. So the template needs no change: the repo copy changes, and its answers file (`.claude/bootstrap.json`) changes with it, so a later `/bootstrap-project --upgrade` renders the same list (no config drift in verify.mjs).
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **Conductor (sprint night-1217, #376):** fix the folder lists first, then launch the worker page plan unchanged — the worker page is a sprint ticket and the conductor never launches by hand.
- **The edits of `.claude/bootstrap.json` and `.claude/scripts/plan-lanes.mjs` are step 0 (owner, by hand, on main before launch), with `render.mjs . --rehash` in the same commit.** Reason: a headless run cannot write `.claude/` (`.claude/skills/skill-1-plan/SKILL.md` Step 3.5, `.claude/skills/skill-auto-pipeline/SKILL.md`, PROTECTED in `.claude/scripts/codex-step.mjs`); the pipeline plans that changed plan-lanes.mjs did the same (`.plans/done/20261122-152506-move-apps-out-of-scripts.md` step 0, `.plans/done/20261127-224222-plan-lanes-waiting-state.md`); `skills/bootstrap-project/SKILL.md` asks for `--rehash` after a hand edit of `bootstrap.json`, else the dashboard shows "bootstrap update". The run worktree starts from `origin/main`, so it sees step 0.
- **The new entries go right after `apps/scout/` and before `apps/plans-mac/`, `apps/ab-test/` first, then `apps/test-worker/`, in `layout.folders`, FOOTPRINT_ROOTS and the AGENTS.md Layout table.** Reason: render.mjs keeps the order of `layout.folders`, so FOOTPRINT_ROOTS equals its render (no config drift); AGENTS.md already has `apps/ab-test/` between `apps/scout/` and `apps/plans-mac/`.
- **No template change.** Reason: the template takes the roots from the answers (`@@LANES_ROOTS@@`); this is a value of this repo, not of every project.
- **The test checks the real repo files, not only a rendered sample repo.** Reason: the defect is a missing value in this repo; a test of the generic template passes with the defect present. The rendered-repo test stays as a guard of the placement rule (a new file and a tracked file under a layout folder are hard), not as proof of this fix.
- **The plan-lanes placement of the worker page plan is an owner check after the merge, not a run check.** Reason: `node .claude/scripts/plan-lanes.mjs --json` has no allow rule for a headless run (`.claude/settings.json`, RUN_EXTRA_ALLOW and the fixed rules of write_run_settings() in `.claude/scripts/auto-pipeline.sh`), and the worker page plan can be gone from `.plans/` by then.
- **Owner (Q1):** A — the owner made step 0 on main by hand (commit aac7ba81: `layout.folders` and FOOTPRINT_ROOTS with `apps/ab-test/` and `apps/test-worker/`, renderHash 5d5f0e48); the run does steps 1–3 (the AGENTS.md row, the tests, the release note).

## Hard rules

- Restart after dashboard changes: not touched — no file under `apps/dashboard/` changes.
- No npm dependencies: not touched — the test uses only node:test, node:assert, node:fs and node:child_process.
- Public repo: no private data: the new rows name only repo folders; no client names, private paths or secrets.
- Global rules affect every project: not touched — the root `CLAUDE.md` and `skills/` do not change (the template stays as it is).
- Never stop processes by name: not touched — no process is started or stopped.
- Tests for logic changes: the config change gets tests in `test/bootstrap-project-plan-lanes.test.mjs`.
- Docs: current state only: the new AGENTS.md Layout row describes the folder as it is, one line.

## Contracts

None. `layout.folders[]` keeps its shape `{path, what}` (`skills/bootstrap-project/references/contracts.md`).

## Reference implementation

- Closest existing pattern: `.plans/done/20261212-050000-dashboard-feature-folders-base.md` step 6 (commit 8bd16c38, a hand commit): it added `apps/dashboard/features/` to `layout.folders`, FOOTPRINT_ROOTS and the AGENTS.md Layout table in one change. For the split into an owner step 0 and run steps: `.plans/done/20261122-152506-move-apps-out-of-scripts.md` step 0.
- Files read end to end: the CONFIG block and footprintOf() / resolveName() / isFootprint() of `.claude/scripts/plan-lanes.mjs`; the `layout` block of `.claude/bootstrap.json`; the layout and roots part of `skills/bootstrap-project/scripts/render.mjs` (layoutRows, roots); `test/bootstrap-project-plan-lanes.test.mjs` (the soft folder test) and bootstrapRepo() / runLanes() of `test/bootstrap-project-helpers.mjs`.
- Mirror: the `apps/dashboard/features/` entry → the `apps/ab-test/` and `apps/test-worker/` entries; the test "plan-lanes treats a soft folder entry as soft for every file under it" → the new rendered-repo test.
- Deviations: one more test reads this repo's own files (`.claude/bootstrap.json`, `.claude/scripts/plan-lanes.mjs`, `git ls-files apps`) — the other plan-lanes tests use only a rendered sample repo, which cannot see a missing value of this repo.

## Affected files

- `.claude/bootstrap.json` — modified (owner, by hand, step 0, done in aac7ba81): two layout.folders entries and the new renderHash
- `.claude/scripts/plan-lanes.mjs` — modified (owner, by hand, step 0, done in aac7ba81): the two roots in FOOTPRINT_ROOTS (CONFIG block only)
- `AGENTS.md` — modified: the Layout row of apps/test-worker/
- `test/bootstrap-project-plan-lanes.test.mjs` — modified: two tests
- `changelog.d/20261217-plan-lanes-app-roots.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The test file is already in the npm test glob (`test/*.test.mjs`).

## Breaking changes

None. A plan that names a file under the two folders now counts it as hard footprint. Two plans that share such files follow the existing overlap rule of plan-lanes (MINOR_MAX_SHARED: one or two shared hard files are a minor overlap, more join one lane). No other reader of FOOTPRINT_ROOTS or layout.folders changes behaviour except the AGENTS.md Layout table that a later render makes (it gets the two rows, which this plan adds by hand already).

## Steps

0. **Done** (owner, commit aac7ba81 on main, renderHash 5d5f0e48; the run does not repeat it). (owner, by hand, on main before launch) In `.claude/bootstrap.json`, `layout.folders`: after the `apps/scout/` entry and before the `apps/plans-mac/` entry, add `{ "path": "apps/ab-test/", "what": "The A/B test harness: the pipeline against a plain Claude session on merged tickets; guide docs/ab-test.md" }` (the same text as the AGENTS.md row), then `{ "path": "apps/test-worker/", "what": "The test worker: takes test jobs from the dashboard's test line and runs them on another computer (worker.mjs, start.mjs, bench.mjs)" }`. In `.claude/scripts/plan-lanes.mjs`, CONFIG block, FOOTPRINT_ROOTS: insert `'apps/ab-test/', 'apps/test-worker/'` right after `'apps/scout/'`; change nothing outside the CONFIG block. Before the edits, run `node ~/.claude/skills/bootstrap-project/scripts/render.mjs . --status`: when its `hash` differs from `saved`, an upgrade already waits, so run that upgrade first (a rehash would hide it). After the edits, run `node ~/.claude/skills/bootstrap-project/scripts/render.mjs . --rehash`, commit the two files on main and push. The conductor launches this plan only when that commit is on `origin/main`.
1. In `AGENTS.md`, Layout table: add the row for `apps/test-worker/` with the same text as its `what` in step 0, right after the `apps/ab-test/` row (before `apps/plans-mac/`). The `apps/ab-test/` row is already there.
2. In `test/bootstrap-project-plan-lanes.test.mjs`, add the tests of **Tests**.
3. Add the release note `changelog.d/20261217-plan-lanes-app-roots.yaml` with `/changelog-entry` (kind fixed, audience internal, scope tooling).
4. (owner, after the merge) Run `node .claude/scripts/plan-lanes.mjs --json` and check that the entry of `20261216-232519-worker-job-status-page` (when it is still in `.plans/`) is not in `excluded` and has an empty `unresolvedNames`.

## Tests

### Unit tests

- **"this repo's plan-lanes roots cover every app folder"** (new, in `test/bootstrap-project-plan-lanes.test.mjs`): find the repo root from import.meta.url (the parent of `test/`). Read FOOTPRINT_ROOTS from the root's `.claude/scripts/plan-lanes.mjs` (the regex `/^const FOOTPRINT_ROOTS = (.*);$/m`, as the drift test of `test/bootstrap-project-run-rules.test.mjs` matches the same line; the value parsed with JSON.parse after the single quotes become double quotes), and the top-level folders of `git ls-files apps` run in the root (`apps/<name>/`). Assert each app folder starts with a root, and name the missing folders in the message. Also assert that the `layout.folders[].path` list of the root's `.claude/bootstrap.json` (each path cleaned as render.mjs does: a leading `./` removed, a missing trailing `/` added), followed by `docs/`, `scripts/`, `.github/` with duplicates removed, equals FOOTPRINT_ROOTS (the render rule of render.mjs). Fails without step 0 (`apps/test-worker/` and `apps/ab-test/` are missing), and fails later when a new tracked app folder has no root. A new app folder with no tracked file yet is not seen (git ls-files); the plan that adds it adds its root.
- **"plan-lanes counts new and tracked files under a layout folder as hard"** (new, a guard of the placement rule; it renders the template, so it does not prove step 0): bootstrapRepo() with `layout.folders` plus `{ path: 'apps/test-worker/', what: 'Test worker' }`; write and commit only the file `apps/test-worker/worker.mjs` in the sample repo (git with the made-up identity `Ana Example` / `ana@example.test`, as the worktree test of the same file does); plan `ana-worker-page` whose `## Affected files` names only `apps/test-worker/page.mjs` (new, not tracked) and plan `bea-worker-fix` that names only `apps/test-worker/worker.mjs`; runLanes(). Assert neither slug is in `excluded`, `ana-worker-page` has `hardFiles` `['apps/test-worker/page.mjs']`, `hardFileCount` 1 and empty `unresolvedNames`, and `bea-worker-fix` has `hardFiles` `['apps/test-worker/worker.mjs']`. A second sample repo with no such folder entry: `ana-worker-page` is in `excluded` with `unresolvedNames` `['apps/test-worker/page.mjs']` (the defect shape of #376).

### End-to-end tests

None — no HTTP endpoint changes.

### Harness constraints

None. The tests run plan-lanes.mjs as a child process in a temp repo (as the other tests of the file do) and read this repo's files read-only.

### AI output

None.

## Browser test

None — no screen changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one test/bootstrap-project-plan-lanes.test.mjs
node .claude/scripts/check-slot.mjs full
```

The placement check of the worker page plan is step 4 (owner, after the merge).
