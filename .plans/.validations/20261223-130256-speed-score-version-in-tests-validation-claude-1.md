**Validation round:** 1

## Plan validation: 20261223-130256-speed-score-version-in-tests.md

**Verdict:** APPROVE

Checked against `origin/sprint/night-1223` (tip `0ceac2d3`) and `origin/main`, by reading only. No test was run.

### Blocking issues

None.

### Non-blocking concerns

- [Launch hold] The plan has `- **Base**: sprint/night-1223`, and the caller's background says that the owner ended this sprint. `sprintBaseProblem()` in `apps/dashboard/features/sprints/sprints.mjs:97-102` gives "the long sprint … is ended: a plan with Base … runs only while it is proposed, active or paused". `docs/plans-dashboard.md:1545` says that `dash push`, `dash launch` and the `Waits for` start then hold the plan; ▶ Launch and a hand launch stay free. `docs/plans-dashboard.md:109` and `:107` also need the plan file on `origin/sprint/night-1223`; it is not there now. The status in the sprint file was not read (not verified). — No change to the steps. The conductor or the owner must handle the start; name it in the report to the conductor.
- [Estimates] "2 of 4749 tests fail" (Goal) has no command or run that measured it. It comes from the request, and it was not verified here. — Optional: name the source (the full suite run at `0ceac2d3`).

### Edge cases the plan should address

None. A later raise of `BENCH_V` keeps both tests correct, because they use `BENCH_V` and `BENCH_V + 1` (`readScore()` accepts a version from 1 to 1000).

### Evidence

- `BENCH_V = 2` at `apps/test-worker/bench.mjs:21`, exported, raised by `ec9038c3`. `scoreStale()` compares `score.v !== BENCH_V` (`bench.mjs:199`).
- Failure 1: `routes.mjs:332` gives the default book `benchV: BENCH_V`; `speedOf()` gives null for another `v` (`book.mjs:119`); the wait needs `c.ms !== null` (`book.mjs:430`). The written version 1 is at `routes-test-workers.test.mjs:604`, `:616` and `:618`; `BENCH_V` is imported at `:12`.
- Failure 2: `here-speed.test.mjs:15` has `v = 1`, `:57` passes `2` as the other version, `:60` asserts `1`. Step 1 changes all three places and the import at `:7`. The other tests of the file use `scoreAt()` on both sides of the assert or a 25-hour-old score, so they stay correct.
- `main`: the three lines of step 2 are the same, character for character, as in the diff of the two branches; they came with `55b396f6`. `here-speed.test.mjs` and `bench.mjs` do not differ between the branches.
- The `v: 1` values that stay (`routes-test-workers.test.mjs:575`, `:589`, `:593`) only pass through the state. The sibling list of the plan is correct: the book tests pass their own `benchV: 1`, `worker-port.test.mjs` parses only, and the page tests pass their own `benchV`.
- Reference: `bench.test.mjs:173-175` and `worker.test.mjs:832` exist as described.
- Commands: `Bash(node .claude/scripts/check-slot.mjs *)` is in `.claude/settings.json:38`, and no deny rule matches. The two single-file commands fail when the version is wrong.
- Fast lane: neither changed file matches the `riskyPaths` patterns that were read in `.claude/bootstrap.json:252-263`. The lane script was not run.
- Release note: `/skill-5-ship` adds the `no-changelog` label (`SKILL.md:271`), and `changelog.d/README.md` supports the reason.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (none: only a local test helper changes)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (not applicable: no endpoint changes)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261223-130256-speed-score-version-in-tests.md. A validation found no blocking item. Keep the same sections.

BLOCKING:
None.

SHOULD FIX (optional):
1. Name the source of "2 of 4749 tests fail" in the Goal: the full suite run at 0ceac2d3 (evidence: plan line 10).

FOR THE CONDUCTOR (no plan change):
- If sprint night-1223 is ended, dash push, dash launch and the Waits-for start hold this plan; a hand launch stays free (evidence: apps/dashboard/features/sprints/sprints.mjs:97-102, docs/plans-dashboard.md:1545). The plan file must also be on origin/sprint/night-1223 (evidence: docs/plans-dashboard.md:107).

Do not change anything the validation did not flag.
```
