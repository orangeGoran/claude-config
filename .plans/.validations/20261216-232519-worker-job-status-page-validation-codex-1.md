## Plan validation (codex): 20261216-232519-worker-job-status-page.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data exposure] The page copies worker log lines and status file names without filtering, despite promising no paths outside the job folder. Setup failures log an absolute `logFile` path, and `treeOf()` preserves paths outside the job folder. Both can reach `/status.json`, including over Tailscale. — [worker.mjs:793](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:793), [job-status.mjs:174](/Users/gorantubic/Workspace/claude-config/apps/test-worker/job-status.mjs:174), [plan:98](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:98) — Define and test redaction at the page boundary for both lines and status fields.
- [Sampling] The proposed five-second guard applies to page reads, but `tick()` calls `sample()` directly. A tick immediately after a page-triggered sample can therefore run `ps` again within five seconds. The plan also does not specify how a rejected fire-and-forget sample is caught; the current tick catches failures. — [plan:96](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:96), [worker.mjs:685](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:685) — Give sampling one shared freshness and error-handling path, retain the terminal tick’s output and phase guards, and test overlapping reads, ticks and failures.
- [Integration] The plan presents the Tailscale bind as a command-line option for the normal `npm run worker` flow, but the launcher parses its own options and builds worker arguments from saved settings; it does not forward these new options. — [plan:34](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:34), [start.mjs:34](/Users/gorantubic/Workspace/claude-config/apps/test-worker/start.mjs:34), [start.mjs:250](/Users/gorantubic/Workspace/claude-config/apps/test-worker/start.mjs:250) — Wire and test the options through the launcher, or document an explicit supported direct-worker invocation.
- [Verification] The browser test requires a local worker but gives no executable startup command or headless allow rule for one. The dashboard command is allowed, but the checked-in settings and pipeline rules do not provide a matching worker command. The run can block before the browser test. — [plan:138](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:138), [settings.json:4](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:4), [auto-pipeline.sh:82](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:82) — Specify a complete authorized startup and cleanup procedure, including the applicable headless allow rule.
- [Duplicate side effects] The page server logs a listen error and `main()` also logs the rejected `ready` promise. With `log: out`, an occupied port produces two lines, contrary to the specified one-line behavior. — [plan:94](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:94), [plan:98](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232519-worker-job-status-page.md:98) — Assign listen-error logging to one owner and assert one line in the command test.

### Non-blocking concerns

- [References] `statusOf()` and the job’s `status()` do not exist in the current checkout; they are proposed by the prerequisite plan. Their final signatures cannot be verified until that plan merges. — [prerequisite plan:98](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232518-worker-job-status-shipyard.md:98) — Recheck the merged implementation before this plan runs.
- [Security] The reference dashboard checks `Origin` and `Sec-Fetch-Site` as well as `Host`; the new page specifies only the Host check. Explain the deviation or include equivalent cross-site checks and tests. — [server.mjs:216](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:216)

### Edge cases the plan should address

- A phase or child changes while a page sample is in flight; stale samples must not replace the new phase’s state.
- A port-zero test must validate Host against the actual listening port.
- A sample fails or the server fails to listen; shutdown must still release the worker lock and complete.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
1. Define and test page-boundary redaction for outside-job paths in both log lines and status file names before they reach JSON or HTML. Existing setup-failure logs contain absolute paths, and treeOf() preserves outside paths (evidence: apps/test-worker/worker.mjs:793, apps/test-worker/job-status.mjs:174, .plans/20261216-232519-worker-job-status-page.md:98).
2. Make ticks and page reads share one five-second sampling guard and catch fire-and-forget failures; preserve terminal output and phase/child guards, and test overlap and failure (evidence: .plans/20261216-232519-worker-job-status-page.md:96, apps/test-worker/worker.mjs:685).
3. Wire and test the page options through npm run worker, or document an explicit supported direct-worker invocation for the Tailscale bind and other options (evidence: .plans/20261216-232519-worker-job-status-page.md:34, apps/test-worker/start.mjs:34, apps/test-worker/start.mjs:250).
4. Give the browser test a complete worker startup and PID-based cleanup procedure with a matching headless allow rule (evidence: .plans/20261216-232519-worker-job-status-page.md:138, .claude/settings.json:4, .claude/scripts/auto-pipeline.sh:82).
5. Assign listen-error logging to one owner and test that an occupied port produces exactly one line (evidence: .plans/20261216-232519-worker-job-status-page.md:94, .plans/20261216-232519-worker-job-status-page.md:98).

SHOULD FIX:
1. Recheck statusOf() and job.status() against the merged prerequisite before implementation; they are not yet present in the checkout (evidence: .plans/20261216-232518-worker-job-status-shipyard.md:98).
2. Explain the omission of Origin and Sec-Fetch-Site checks from the dashboard reference, or specify equivalent checks and tests (evidence: apps/dashboard/server.mjs:216).

ADD THESE EDGE CASES:
- A phase or child changes while a page sample is in flight.
- A port-zero test validates Host against the actual listening port.
- Sampling or listening fails and shutdown still releases the lock and completes.

Do not change anything the validation did not flag.
```