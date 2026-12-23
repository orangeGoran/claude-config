**Validation round:** 2

## Plan validation: 20261223-130256-speed-score-version-in-tests.md

**Verdict:** APPROVE

Checked against `origin/main` at `30044c87` and `origin/sprint/night-1223` at `0ceac2d3`. Review by reading only: no test was run.

### Blocking issues
- None.

### Non-blocking concerns
- None that needs a plan change. For information: the plan says that the full suite is not one of its checks, but the pipeline can still run "Test (full)" by its own rules (`.claude/skills/skill-3-test/SKILL.md:157`). A failure there in a file that this plan does not touch belongs in the run report. Not verified: whether `main` has other failing tests; a full run on `main` would prove it.

### Edge cases the plan should address
- None. `BENCH_V + 1` is 3, inside the 1–1000 range that `readScore()` accepts (`apps/test-worker/bench.mjs:176`), so the old file is read and is stale by its version, not rejected as a bad file.

### What was checked
- `here-speed.test.mjs:7` (import), `:15` (`v = 1`), and the test "a fresh file → no measure; a file of another v → one measure" (`scoreAt(…, 2)`, last assert `1`) exist on `origin/main` as the plan describes. The sprint branch has the same helper and the same calls.
- `BENCH_V` is exported and is 2 on both branches (`bench.mjs:21`). `scoreStale()` compares the version (`bench.mjs:199`). Commit `ec9038c3` raised the version, did not change `here-speed.test.mjs`, and is in the sprint branch.
- After Step 1 the fresh score has version 2 (0 measures), and the old score has version 3 (1 measure, new file with version 2). The test fails if the version check of `scoreStale()` goes away. The other tests of the file use `scoreAt()` on both sides or by age only, so they need no change.
- Commit `55b396f6` is on `origin/main` and has the fix of "the default book gets the score of this computer: …" (`routes-test-workers.test.mjs:607`, `:619`, `:621`). The sprint branch still has version 1 there (`:604`, `:616`, `:618`).
- The sibling list is correct: the other fixed versions use their own `benchV`, or no code compares them.
- The reference lines exist: `bench.test.mjs:173-175` and `worker.test.mjs:801`.
- Base and hold: with Base `main` and no Sprint line, `sprintBaseProblem()` gives null (`apps/dashboard/features/sprints/sprints.mjs:93`), so the hold of round 1 (F1) is gone. The refusal that the plan names for the old base is real (`sprints.mjs:102`).
- "How to verify": the "Test (one file)" row of `AGENTS.md`. The allow rule is `.claude/settings.json:38` (also in `RUN_EXTRA_ALLOW`, `auto-pipeline.sh:83`), and no deny rule matches.
- `no-changelog`: `changelog.d/README.md:52` supports it, and `/skill-5-ship` adds the label (`SKILL.md:271`).
- Leftover text of the old version: none. The remaining mentions of `sprint/night-1223` give the reason or record the conductor decision.
- Not verified: the count "2 of 4749" (the plan names the conductor as its source; the log of that run would prove it), and the ended status of the sprint.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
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
Plan validated clean — no changes required.
```
