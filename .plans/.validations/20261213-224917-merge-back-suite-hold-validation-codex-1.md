## Plan validation (codex): 20261213-224917-merge-back-suite-hold.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decision] The plan records “Who may force” as an open owner question but implements option A before the owner decides — `.plans/20261213-224917-merge-back-suite-hold.md:44`, `AGENTS.md:52` — the project rules require the plan to leave decision-dependent work open. Obtain and record the decision, or defer the dependent force steps.
- [Integration] A suite already running for the requested tip is treated as the merge-back run, but only jobs marked `why: 'merge-back'` emit `sprint-suite` — `.plans/20261213-224917-merge-back-suite-hold.md:126`, `.plans/20261213-224917-merge-back-suite-hold.md:128`, `apps/dashboard/features/test-line/branch-suite.mjs:512` — if an automatic run is already in progress, merge-back holds without the completion event that resumes the walk. Register the merge-back interest in the existing job and emit the completion event once, with tests.
- [Integration] The plan says an ended sprint row disappears after its job ends, but `view()` falls back to **all saved branches** when there is no good tip cache — `apps/dashboard/features/test-line/branch-suite.mjs:557`, `apps/dashboard/features/test-line/branch-suite.mjs:560`, `.plans/20261213-224917-merge-back-suite-hold.md:129` — a newly saved ended-sprint result remains visible indefinitely in that case. Filter fallback rows against eligible branches while retaining the planned running and queued rows; test the no-cache case.
- [Correctness] The PR uses the current branch name after the suite verdict is checked against an earlier fetched tip — `apps/dashboard/features/sprints/merge-back.mjs:241`, `apps/dashboard/features/sprints/merge-back.mjs:202`, `.plans/20261213-224917-merge-back-suite-hold.md:133` — a push between the check and PR creation can open a PR containing a tip that has not passed the suite. Add a head-consistency guard and define how to handle a changed head, including a race test.
- [Verification] The browser-test server command omits `DASH_WATCH_MS=0` and starts with `DASH_PORT=<free port>`, whereas the run allow rule matches `DASH_PORT=* node ...` with no intervening assignment — `.plans/20261213-224917-merge-back-suite-hold.md:182`, `.claude/scripts/auto-pipeline.sh:81` — the stated command has no matching headless allow rule. Use the allowed command shape or add an appropriate allowed command through the project’s command process.

### Non-blocking concerns

- [Failure reporting] A root-lock collision or failed initial state write can end a job without a result or completion event — `apps/dashboard/features/test-line/branch-suite.mjs:392`, `apps/dashboard/features/test-line/branch-suite.mjs:411` — document how the held walk is retried and test that path.
- [Verification] The `grep` check proves only that `suiteNow` appears somewhere in the file, not that it is registered in `SPRINTS_NEEDS` — `.plans/20261213-224917-merge-back-suite-hold.md:195` — rely on a targeted registration test or make the check specific.

### Edge cases the plan should address

- A merge-back request arrives while an automatic run of the same project, branch and tip is running; completion must resume the walk once.
- A suite result is saved before any successful tip-cache read; an ended sprint row must disappear after the run.
- The sprint branch advances after its suite verdict but before PR creation.
- A requested job exits before writing a result, including a busy root lock or state-write failure.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-224917-merge-back-suite-hold.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Obtain and record the owner’s decision on who may force, or defer the force implementation that depends on it. The plan currently chooses option A while listing the question as open. (evidence: .plans/20261213-224917-merge-back-suite-hold.md:44; AGENTS.md:52)
2. Register merge-back interest when an existing automatic job runs the same project, branch and tip, and emit the completion event once so the conductor can resume the walk. Add a test. (evidence: .plans/20261213-224917-merge-back-suite-hold.md:126; .plans/20261213-224917-merge-back-suite-hold.md:128; apps/dashboard/features/test-line/branch-suite.mjs:512)
3. Filter view() fallback rows so an ended sprint’s saved result does not remain visible after its run, while retaining running and queued rows. Test without a successful tip cache. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:557; apps/dashboard/features/test-line/branch-suite.mjs:560; .plans/20261213-224917-merge-back-suite-hold.md:129)
4. Add a head-consistency guard and handling for a sprint branch that advances between the suite verdict and PR creation. Add a race test. (evidence: apps/dashboard/features/sprints/merge-back.mjs:241; apps/dashboard/features/sprints/merge-back.mjs:202; .plans/20261213-224917-merge-back-suite-hold.md:133)
5. Give the browser-test server a command that has a headless allow rule, or add an appropriate allowed command through the project’s command process. (evidence: .plans/20261213-224917-merge-back-suite-hold.md:182; .claude/scripts/auto-pipeline.sh:81)

SHOULD FIX:
1. Define and test retry behavior when a suite job exits without writing a result, including a busy root lock or failed initial state write. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:392; apps/dashboard/features/test-line/branch-suite.mjs:411)
2. Replace or supplement the broad suiteNow grep with a check that proves registration in SPRINTS_NEEDS. (evidence: .plans/20261213-224917-merge-back-suite-hold.md:195)

ADD THESE EDGE CASES:
- An automatic job already runs the requested project, branch and tip when merge-back is called.
- The ended-sprint result is saved before any successful tip-cache read.
- The sprint branch advances between the suite verdict and PR creation.
- A requested suite job exits before writing its result.

Do not change anything the validation did not flag.
```