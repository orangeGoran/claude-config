## Plan validation (codex): 20261216-232518-worker-job-status-shipyard.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The first beat runs before `drain` is initialized. The proposed `status()` calls `drain()`, so the prescribed catch would send a null status on the first beat, contrary to the planned test and delaying the first status until a later beat. — `apps/test-worker/worker.mjs:650`, `apps/test-worker/worker.mjs:662` — Move initialization or the first beat so `status()` can run before that request, and test the first beat.
- [Verification] The browser-test worker command has no headless allow rule, and it omits `--bench off`, which the dashboard rules require for tests that spawn a worker. — `.plans/20261216-232518-worker-job-status-shipyard.md:140`, `.claude/settings.json:38`, `.claude/scripts/auto-pipeline.sh:82`, `apps/dashboard/AGENTS.md:20` — Use an authorized test setup with the benchmark disabled, or add the required command and allow rule through the applicable owner-by-hand process.
- [Tests] Adding `status` to every `liveJobs()` item breaks an existing exact equality assertion, but the plan does not include updating that test. — `apps/dashboard/features/test-workers/book.mjs:579`, `apps/dashboard/features/test-workers/book.test.mjs:573` — Include the existing test in the affected files and update its expected object.
- [Behavior] The browser test expects seconds to increase on every five-second redraw, but the plan sends fresh times only every ten-second beat and renders the stored values without adjustment. — `.plans/20261216-232518-worker-job-status-shipyard.md:35`, `apps/dashboard/features/test-line/drawer.js:190` — Specify how the view advances elapsed and silence times between beats, including warning behavior, or change the expected refresh behavior.
- [Behavior] The status object truncates the file list to five, but the terminal calculates `(+N)` from the full list. With more than five files, the proposed view reports an incorrect count despite promising the same status parts. — `apps/test-worker/job-status.mjs:208`, `.plans/20261216-232518-worker-job-status-shipyard.md:98` — Carry a bounded total or remaining count and test more than five files.

### Non-blocking concerns

- [Documentation] The API documentation enumerates live-job fields but the plan only adds a separate status paragraph. — `docs/plans-dashboard.md:260` — Update the field list to include `status`.
- [Validation] The proposed 31-second stale-status test can lose the job first because `liveJobs()` calls `expire()` and the beat limit is 30 seconds. — `apps/dashboard/features/test-workers/book.mjs:366`, `apps/dashboard/features/test-workers/book.mjs:579` — Keep the job alive with a beat that omits status before checking expiry.
- [Reference] The breaking-changes section points to Step 5 for the port change; it is Step 6. — `.plans/20261216-232518-worker-job-status-shipyard.md:92` — Correct the reference.

### Edge cases the plan should address

- A phase or child changes while `ps` is pending — retain the existing guard before saving the sampled tree.
- A status contains an absolute test path outside the job folder — decide whether exposing that path in the dashboard is acceptable and test the chosen behavior.
- Malformed or missing required numeric and boolean fields — specify whether the whole status is dropped or fields are replaced, and test that behavior.
- Concurrent or delayed beats arrive out of order — ensure an older response cannot replace newer job progress.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-232518-worker-job-status-shipyard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Initialize drain() and status() before the first beat, or move the first beat after initialization, and retain a test proving the first beat carries status. (evidence: apps/test-worker/worker.mjs:650, apps/test-worker/worker.mjs:662)
2. Replace the browser-test worker command with an authorized headless setup, include --bench off, and provide any required command and allow rule through the applicable owner-by-hand process. (evidence: .plans/20261216-232518-worker-job-status-shipyard.md:140, .claude/settings.json:38, .claude/scripts/auto-pipeline.sh:82, apps/dashboard/AGENTS.md:20)
3. Add book.test.mjs to the affected files and update its exact liveJobs() expectation to include the new status field. (evidence: apps/dashboard/features/test-workers/book.test.mjs:573)
4. Specify how elapsed and silence times advance on five-second redraws between ten-second beats, including warning behavior, or change the browser-test expectation. (evidence: .plans/20261216-232518-worker-job-status-shipyard.md:35, apps/dashboard/features/test-line/drawer.js:190)
5. Preserve the total or remaining file count when limiting the transmitted file list, and test the displayed (+N) with more than five files. (evidence: apps/test-worker/job-status.mjs:208, .plans/20261216-232518-worker-job-status-shipyard.md:98)

SHOULD FIX:
1. Update the documented GET /api/workers live-job field list to include status. (evidence: docs/plans-dashboard.md:260)
2. Keep the job alive with a beat that omits status before testing status expiry after 31 seconds. (evidence: apps/dashboard/features/test-workers/book.mjs:366, apps/dashboard/features/test-workers/book.mjs:579)
3. Correct the port-change step reference from Step 5 to Step 6. (evidence: .plans/20261216-232518-worker-job-status-shipyard.md:92)

ADD THESE EDGE CASES:
- A phase or child changes while ps is pending; save a sample only after the existing guard.
- An absolute test path outside the job folder reaches the status; specify and test the intended exposure.
- Required numeric or boolean status fields are malformed or missing; define and test the sanitization result.
- Concurrent or delayed beats arrive out of order; prevent older progress from replacing newer progress.

Do not change anything the validation did not flag.
```