## Plan validation (codex): 20261216-232519-worker-job-status-page.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The page’s log ring can expose absolute paths outside the worker home. The plan applies `hideHome()` to raw worker lines, but `treeOf()` preserves paths outside the job folder and `statusText()` prints them; those status lines go to `out` and therefore into the proposed ring — [plan:107](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:107), [job-status.mjs:172](/Users/gorantubic/Workspace/claude-config/apps/test-worker/job-status.mjs:172), [worker.mjs:704](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:704) — A Tailscale reader can receive a private path even though plan 2 sanitizes its status object. Sanitize the status lines supplied to the page, or build a separate safe ring, and test an external absolute test path.

- [Sampling] The sample age is not invalidated when a phase or child changes — [plan:103](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:103), [predecessor plan:104](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232518-worker-job-status-shipyard.md:104) — Plan 2 clears `st.tree` on a phase change, but a recent `sampledAt` can suppress sampling the new child for five seconds. A discarded in-flight sample can also leave the new phase without a fresh sample. Specify phase- and child-aware freshness and test both transitions, while retaining the one-sample-at-a-time limit.

- [Headless permissions] The Browser test contains `npm run worker -- --yes`, but no listed headless allow rule covers it — [plan:146](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:146), [.claude/settings.json:4](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:4), [auto-pipeline.sh:82](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:82) — The validation skill requires every Browser test command to have an allow rule, even though the plan assigns this test to the owner. Resolve the command and permission requirement with the owner, or revise the Browser test to use an allowed command and safe test setup.

### Non-blocking concerns

- [Wiring] `statusTextOf()` is exported in Step 6b and called by `pageState()`, but its import into `worker.mjs` is absent from Wiring & registration — [plan:84](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:84), [plan:104](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:104). Add the import explicitly.

- [Dependency] The predecessor’s `statusOf()` and per-job `status()` do not exist in the current checkout; their final signatures cannot yet be verified — [plan:7](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:7), [predecessor plan:103](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232518-worker-job-status-shipyard.md:103). Recheck the merged implementation before this plan runs, as its context already directs.

### Edge cases the plan should address

- A sample finishes after a phase or child change: discard its result, then allow the current child to receive a fresh sample.
- A terminal status line includes an absolute test path outside the worker home: neither page endpoint should expose that path.
- Repeated requests while a failed sample is retried: preserve the stated sampling limit and keep the worker responsive.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261216-232519-worker-job-status-page.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Sanitize status lines supplied to the page, or build a separate safe ring, so an absolute test path outside the worker home cannot leave either endpoint. Add a test for that path. The current treeOf() preserves external paths, statusText() prints them, and the proposed ring only hides the home path. (evidence: apps/test-worker/job-status.mjs:172, apps/test-worker/worker.mjs:704, .plans/20261216-232519-worker-job-status-page.md:107)
2. Define phase- and child-aware sample freshness. A phase change must not let a recent sample timestamp suppress a sample of the new child; an in-flight sample discarded after a change must allow a fresh one. Retain the one-sample-at-a-time limit and add transition tests. (evidence: .plans/20261216-232519-worker-job-status-page.md:103, .plans/20261216-232518-worker-job-status-shipyard.md:104)
3. Resolve the Browser test command and permission requirement with the owner, or use an allowed command and safe test setup. The validation skill requires an allow rule for every Browser test command, and npm run worker -- --yes has none in the listed headless rules. (evidence: .plans/20261216-232519-worker-job-status-page.md:146, .claude/settings.json:4, .claude/scripts/auto-pipeline.sh:82)

SHOULD FIX:
1. Add the statusTextOf() export and its import by worker.mjs to Wiring & registration. (evidence: .plans/20261216-232519-worker-job-status-page.md:84, .plans/20261216-232519-worker-job-status-page.md:104)
2. Recheck statusOf() and per-job status() against the merged predecessor before this plan runs; their final signatures do not yet exist in the current checkout. (evidence: .plans/20261216-232519-worker-job-status-page.md:7, .plans/20261216-232518-worker-job-status-shipyard.md:103)

ADD THESE EDGE CASES:
- A sample completes after a phase or child change, then the current child needs a fresh sample.
- A terminal status line contains an absolute test path outside the worker home; neither page endpoint exposes it.
- Repeated requests during sample failures preserve the sampling limit and worker responsiveness.

Do not change anything the validation did not flag.
```