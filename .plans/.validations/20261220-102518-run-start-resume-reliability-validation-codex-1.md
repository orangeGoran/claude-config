## Plan validation (codex): 20261220-102518-run-start-resume-reliability.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] The old-record retry check uses `rel` before its existing declaration — `apps/dashboard/features/conductor/routes.mjs:715`, `apps/dashboard/features/conductor/routes.mjs:722`, `.plans/20261220-102518-run-start-resume-reliability.md:127` — following the step literally throws a `ReferenceError` for a failed record without a hash. Move the declaration before the check and test that path.
- [Compatibility] The proposed row expression accesses `w.resumeHolds[slug]` without guarding a missing `resumeHolds` map — `apps/dashboard/routes/project-runs.mjs:253`, `apps/dashboard/routes/project-runs.mjs:328`, `.plans/20261220-102518-run-start-resume-reliability.md:129` — existing watch files lack that field, so `/api/state` can fail. Guard the map as well as the record and test an old watch file.
- [Control flow] The plan changes the cached-gate branch to continue but does not change the separate `if (r.closed) break` after the first gate check — `apps/dashboard/features/watcher/watcher.mjs:473`, `apps/dashboard/features/watcher/watcher.mjs:494`, `.plans/20261220-102518-run-start-resume-reliability.md:125` — the first due plan that discovers a closed gate and the remaining due plans will not all receive held records in that tick. Specify recording the first hold and continuing after `r.closed`; test multiple due plans against an initially uncached closed gate.
- [Duplicate events] The proposed hold record remembers only the most recent kind, while D4 requires one event per stop and kind — `.plans/20261220-102518-run-start-resume-reliability.md:31`, `.plans/20261220-102518-run-start-resume-reliability.md:122` — a `gate → hold → gate` sequence emits the gate event twice. Persist the kinds already reported for the stop separately from the current display reason, and test transitions and a new stop.
- [Verification permissions] `bash -n` and `wc -l` have no matching headless allow rule, and `wc -l` alone does not fail when the file exceeds 800 lines — `.plans/20261220-102518-run-start-resume-reliability.md:189`, `.plans/20261220-102518-run-start-resume-reliability.md:190`, `.claude/settings.json:4`, `.claude/scripts/auto-pipeline.sh:82`, `.claude/scripts/auto-pipeline.sh:567` — the run can block, and the size check does not enforce its stated threshold. Replace them with real, permitted checks that fail on invalid syntax and excess size, or arrange the required command registration and permissions before the run.

### Non-blocking concerns

- [Test discrepancy] Step 12 places `engines_save` after `engine_line` on resume, while the test requires both restore and save before it — `.plans/20261220-102518-run-start-resume-reliability.md:132`, `.plans/20261220-102518-run-start-resume-reliability.md:148` — choose one order and make the test match.
- [Accuracy] The proposed plan-lanes message says the watcher checks changed lines again when the start failed, but the fallback cannot do that when neither stored waits array exists — `.plans/20261220-102518-run-start-resume-reliability.md:28`, `.plans/20261220-102518-run-start-resume-reliability.md:133` — qualify the message for that old-record case.
- [Not verified] The production-data claim in the plan was not checked under this reading-only review. Inspecting the applicable non-secret state records in an authorized environment would establish their shapes and count — `.plans/20261220-102518-run-start-resume-reliability.md:23`.

### Edge cases the plan should address

- A failed old start has no hash, and the plan commit and failure occur in the same second — the commit timestamp has second precision, while the failure timestamp can have milliseconds; define the conservative outcome.
- A saved engine file is missing, unreadable, partially written, or contains an invalid engine value — the launcher should preserve the stated fallback and continue without silently selecting an unintended engine.
- A retry go record is present while a run or worktree appears before the next watcher tick — the existing guards must still prevent a second start.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-102518-run-start-resume-reliability.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Move the plan-relative `rel` declaration before the old failed-record commit lookup, and test a failed record without a hash. The current declaration is after the proposed use. (evidence: apps/dashboard/features/conductor/routes.mjs:715, apps/dashboard/features/conductor/routes.mjs:722, .plans/20261220-102518-run-start-resume-reliability.md:127)
2. Guard a missing or malformed `resumeHolds` map before reading a row's record, and test an old watch file with no map. (evidence: apps/dashboard/routes/project-runs.mjs:253, apps/dashboard/routes/project-runs.mjs:328, .plans/20261220-102518-run-start-resume-reliability.md:129)
3. Handle the first closed gate returned by `withStartLock`: record that plan's hold and continue the loop, rather than retaining `if (r.closed) break`. Test multiple due plans with an initially uncached closed gate. (evidence: apps/dashboard/features/watcher/watcher.mjs:473, apps/dashboard/features/watcher/watcher.mjs:494, .plans/20261220-102518-run-start-resume-reliability.md:125)
4. Persist which hold kinds were already reported for each stop separately from the current displayed reason. Test `gate → hold → gate` and a new stop so each kind emits at most once per stop. (evidence: .plans/20261220-102518-run-start-resume-reliability.md:31, .plans/20261220-102518-run-start-resume-reliability.md:122)
5. Replace or properly register and permit `bash -n` and `wc -l` as headless verification commands. Make the size check fail when the file exceeds its stated limit. (evidence: .plans/20261220-102518-run-start-resume-reliability.md:189, .plans/20261220-102518-run-start-resume-reliability.md:190, .claude/settings.json:4, .claude/scripts/auto-pipeline.sh:82, .claude/scripts/auto-pipeline.sh:567)

SHOULD FIX:
1. Choose the resume ordering of `engines_save` and `engine_line`, then make the implementation step and its test agree. (evidence: .plans/20261220-102518-run-start-resume-reliability.md:132, .plans/20261220-102518-run-start-resume-reliability.md:148)
2. Qualify the plan-lanes message for old failed records with neither saved waits array: the watcher cannot determine that their lines changed. (evidence: .plans/20261220-102518-run-start-resume-reliability.md:28, .plans/20261220-102518-run-start-resume-reliability.md:133)

ADD THESE EDGE CASES:
- An old failed record has no hash and its plan commit and failure occur in the same second; define the conservative retry outcome.
- The engines file is missing, unreadable, partially written, or has an invalid engine value; preserve the intended fallback without stopping the launcher.
- A run or worktree appears after a retry go record is written but before the watcher processes it; retain the guards against a second start.

Do not change anything the validation did not flag.
```