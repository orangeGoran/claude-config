# Plan: Use the current speed-test version in the here-speed test

- **Base**: main
- **Tickets**: #475
- **Lane**: fast

## Goal

Repair the test "a fresh file → no measure; a file of another v → one measure" in `here-speed.test.mjs`. It has the old version `1` of the speed test written in it, and the current version is `BENCH_V` = 2. The test fails on `main` and on `sprint/night-1223`. It is one of the 2 failing tests (of 4749) in the full suite run of `sprint/night-1223` at `0ceac2d3` (reported by the conductor), which hold the PR of that branch to `main`. This plan changes one test file only.

## Context

- Parent plan sections: `docs/roadmap.md`, "Test workers" (no change to it).
- Root cause: commit `ec9038c3` raised `BENCH_V` in `apps/test-worker/bench.mjs` from 1 to 2, and `here-speed.test.mjs` kept the number 1. `scoreStale()` in `bench.mjs` gives true for a score with another version, which is the correct product behavior. So `check()` measures once in place of 0 times for the "fresh" score.
- The other failing test of #475, "the default book gets the score of this computer: …" in `routes-test-workers.test.mjs`, has the same cause. `main` already has its fix (commit `55b396f6`), so this plan does not change that file. The sprint branch gets that fix with the merge of `main`.
- Old data: no fix-up. A saved score of version 1 is measured again by design (`scoreStale()`).
- Decisions taken for this plan: see the next section.
- Open decisions this plan does not take: None

## Decisions taken for the owner

- **Conductor (the owner asked to fix the red tests before the merge-back):** the fix lands on `main`, then `main` is merged into `sprint/night-1223` for its suite — a plan with Base `sprint/night-1223` is refused while that sprint is ended.
- The merge of `main` into `sprint/night-1223` is not a step of this plan: it comes after the merge of this PR.
- No changelog entry, label `no-changelog`: only one test changes, and `changelog.d/README.md` asks for no entry when no reader sees the change.
- The full suite is not a check of this plan: it can have other failing tests on `main` that this plan does not touch. The checks are the changed test file and, after the merge into the sprint branch, the suite of that branch.

## Hard rules

- **Restart after dashboard changes**: the changed file is in `apps/dashboard/features/`, so the rule text covers it, but the server does not load test files. The run does not restart; its report lists the restart under Open items as not needed for behavior.
- **No npm dependencies**: kept, the only new import is `BENCH_V` from a repo file.
- **Public repo: no private data**: kept, only made-up scores.
- **Global rules affect every project**: not touched, no change in the root `CLAUDE.md` or `skills/`.
- **Never stop processes by name**: not touched, no process is started or stopped by hand.
- **Tests for logic changes**: no logic changes; the plan repairs an existing test.
- **Docs: current state only**: not touched, no doc changes.

## Contracts

None. The version comes from the exported `BENCH_V`, not from a number in the test.

## Reference implementation

- Closest existing pattern: `apps/test-worker/test/bench.test.mjs`, the `scoreStale()` asserts, which use `BENCH_V` for a valid score and `BENCH_V + 1` for another version.
- Files read: `apps/dashboard/features/test-workers/here-speed.test.mjs` and `here-speed.mjs` end to end; the score functions of `apps/test-worker/bench.mjs`.
- Mirror: `v: BENCH_V + 1` in `bench.test.mjs` → `BENCH_V + 1` in `here-speed.test.mjs`; `scoreAt` of `apps/test-worker/test/worker.test.mjs` → `scoreAt` of `here-speed.test.mjs`.
- Deviations: None

Sibling tests checked on `main` for the same defect, no change needed:

- `routes-test-workers.test.mjs`: the test that compares the version uses `BENCH_V`. Its other `v: 1` values only pass through the state.
- `book-placement.test.mjs`, `book.test.mjs`, `routes-rank.test.mjs`: they use `makeBook()` with their own `benchV: 1`, or test no version.
- `worker-port.test.mjs`: it tests only the parse of the query; no code compares the version there.
- `workers-view.test.mjs`, `workers-card.test.mjs`: they give their own `benchV` to the page code.
- `watcher-branch-suite.test.mjs`, `bench.test.mjs`, `worker.test.mjs`: they already use `BENCH_V`.

## Affected files

- `apps/dashboard/features/test-workers/here-speed.test.mjs` — modified: import BENCH_V and use it for the current version and the other version

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider.

## Breaking changes

None

## Steps

1. In `apps/dashboard/features/test-workers/here-speed.test.mjs`:
   - Import: `import { BENCH_V, readScore, writeScore } from '../../../test-worker/bench.mjs';`
   - Helper: `const scoreAt = (at, v = BENCH_V) => ({ v, ms: 35000, runs: [35000, 35000, 35000], at });`
   - In the test "a fresh file → no measure; a file of another v → one measure": write the old file with `scoreAt(old.now() - HOUR, BENCH_V + 1)`, and change the last assert to `assert.equal(readScore(old.file, old.now()).v, BENCH_V);`
2. No release note: the PR gets the label `no-changelog` (see Decisions taken for the owner).

## Tests

### Unit tests

- "a fresh file → no measure; a file of another v → one measure": a fresh score of the current version gives 0 measures, and a score of `BENCH_V + 1` gives 1 measure and a new file of version `BENCH_V`. It fails if `scoreStale()` stops the version check.
- All other tests of the file pass with no change of their asserts.

### End-to-end tests

- None: no endpoint changes.

### Harness constraints

None

### AI output

None

## Browser test

None — only one test file changes, no screen changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/here-speed.test.mjs
```
