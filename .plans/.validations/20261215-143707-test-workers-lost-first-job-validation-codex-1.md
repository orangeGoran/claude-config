## Plan validation (codex): 20261215-143707-test-workers-lost-first-job.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Receipt race] After the first receipt timeout, the plan changes a job from `handed` to `waiting`, but accepts a beat or done only in `handed` or `run`. A delayed beat during `waiting` therefore returns `gone`, and the worker stops a job it already received — [plan:116](/Users/gorantubic/Workspace/claude-config/.plans/20261215-143707-test-workers-lost-first-job.md:116), [book.mjs:156](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:156), [worker.mjs:283](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:283). Define how a late beat or done from the assigned worker establishes receipt while waiting, and test that race.
- [Stall handling] The proposed book expiry adjustment cannot preserve a remote job through a dashboard stall longer than 30 seconds: the wrapper independently returns the part to the local line after 30 seconds of failed reads. The remote job can then continue alongside the local run — [plan:119](/Users/gorantubic/Workspace/claude-config/.plans/20261215-143707-test-workers-lost-first-job.md:119), [check-slot.mjs:1235](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1235), [check-slot.mjs:1287](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1287). Specify coordinated timeout and cancellation behavior for this case, including compatibility with an old wrapper, and test recovery after a stall.
- [Project rules] The worker test is instructed to import constants from the dashboard feature’s `book.mjs`, but dashboard rules prohibit code outside a feature folder from importing it — [plan:159](/Users/gorantubic/Workspace/claude-config/.plans/20261215-143707-test-workers-lost-first-job.md:159), [apps/dashboard/AGENTS.md:11](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:11). Test the timing relationship without that cross-feature import, or place the integration check within the feature under the existing rules.

### Non-blocking concerns

- [Verification] The four test commands are real and allowed, but the plan does not state the required background-and-wait procedure for test-line rows — [plan:185](/Users/gorantubic/Workspace/claude-config/.plans/20261215-143707-test-workers-lost-first-job.md:185), [AGENTS.md:133](/Users/gorantubic/Workspace/claude-config/AGENTS.md:133). Add that procedure and run the server test files sequentially.
- [Verification limits] The incident’s historical log and process-start claims were not verified: this review is limited to repository reads. The owner’s requested terminal output and checkout commit would help establish the incident sequence.

### Edge cases the plan should address

- A beat or done arrives after the first receipt timeout but before the next poll — the worker already has the job and must not be stopped merely because it was requeued.
- A dashboard stall exceeds the wrapper’s failed-read timeout — recovery must account for both the remote execution and the locally requeued part.
- A duplicate hand reaches an old worker that lacks the new duplicate-ID guard — rolling upgrades need an explicit safety outcome.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261215-143707-test-workers-lost-first-job.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how a late beat or done from the assigned worker establishes receipt after a handed job returns to waiting, and add tests for both paths. The current worker stops on a 410, so rejecting that beat stops a job it already received. (evidence: .plans/20261215-143707-test-workers-lost-first-job.md:116, apps/dashboard/features/test-workers/book.mjs:156, apps/test-worker/worker.mjs:283)
2. Specify and test coordinated timeout and cancellation behavior when a dashboard stall exceeds the wrapper’s failed-read timeout, including compatibility with an old wrapper. The book’s stall adjustment alone cannot stop the wrapper from returning the part to the local line while the remote job continues. (evidence: .plans/20261215-143707-test-workers-lost-first-job.md:119, skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1235, skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1287)
3. Remove the worker test’s import of book constants across the dashboard feature boundary. Test the timing relationship without that import, or put the integration check inside the feature under the existing rules. (evidence: .plans/20261215-143707-test-workers-lost-first-job.md:159, apps/dashboard/AGENTS.md:11)

SHOULD FIX:
1. State the required background-and-wait procedure for each test-line command and run the server test files sequentially. (evidence: .plans/20261215-143707-test-workers-lost-first-job.md:185, AGENTS.md:133)

ADD THESE EDGE CASES:
- A beat or done arrives after the first receipt timeout but before the next poll.
- A dashboard stall exceeds the wrapper’s failed-read timeout.
- A duplicate hand reaches an old worker without the duplicate-ID guard during a rolling upgrade.

Do not change anything the validation did not flag.
```